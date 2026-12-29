// Whoo no Azure (D-51): App Service (API + web na mesma origem, D-50), PostgreSQL flexível
// sem acesso público, Key Vault com os segredos e Application Insights.
// Nada aqui se aplica sem pedido explícito: valida-se com `az deployment group what-if`.
targetScope = 'resourceGroup'

@description('piloto ou producao: muda os tamanhos e a proteção.')
@allowed(['piloto', 'producao'])
param ambiente string = 'piloto'

@description('Região. Os dados pessoais ficam na UE (RGPD).')
param localizacao string = resourceGroup().location

@description('Prefixo dos nomes dos recursos (só letras minúsculas e números).')
@minLength(3)
@maxLength(12)
param prefixo string = 'whoo'

@description('Utilizador administrador do PostgreSQL. Só para criar os papéis da app (preparar-bd).')
param administradorBd string = 'whooadmin'

@description('Palavra-passe do administrador do PostgreSQL. Passa-se no momento do deploy; nunca no repositório.')
@secure()
param senhaAdministradorBd string

@description('ID do inquilino do Entra ID (para o Key Vault e o login).')
param tenantId string = subscription().tenantId

@description('Grupo do Entra com os administradores da plataforma, que gerem os segredos do Key Vault.')
param grupoAdministradoresId string

@description('ID da aplicação (client ID) registada no Entra ID para o Whoo.')
param entraClientId string

@description('ID de objeto do Entra do primeiro administrador (D-11). Vazio depois do arranque.')
param adminInicialOid string = ''

@description('URL pública da app (ex.: https://whoo.exemplo.pt). Vazio: usa o endereço do App Service.')
param urlPublica string = ''

var producao = ambiente == 'producao'
var sufixo = uniqueString(resourceGroup().id)
var nome = '${prefixo}-${ambiente}'
var etiquetas = {
  aplicacao: 'whoo'
  ambiente: ambiente
  dados: 'pessoais'
}

// ---------------------------------------------------------------- observabilidade

resource registos 'Microsoft.OperationalInsights/workspaces@2023-09-01' = {
  name: '${nome}-registos'
  location: localizacao
  tags: etiquetas
  properties: {
    sku: { name: 'PerGB2018' }
    retentionInDays: producao ? 90 : 30
  }
}

resource insights 'Microsoft.Insights/components@2020-02-02' = {
  name: '${nome}-insights'
  location: localizacao
  kind: 'web'
  tags: etiquetas
  properties: {
    Application_Type: 'web'
    WorkspaceResourceId: registos.id
    // Sem IPs dos clientes na telemetria.
    DisableIpMasking: false
  }
}

// ---------------------------------------------------------------- rede

resource rede 'Microsoft.Network/virtualNetworks@2024-01-01' = {
  name: '${nome}-rede'
  location: localizacao
  tags: etiquetas
  properties: {
    addressSpace: { addressPrefixes: ['10.40.0.0/16'] }
    subnets: [
      {
        name: 'app'
        properties: {
          addressPrefix: '10.40.1.0/24'
          delegations: [{ name: 'app', properties: { serviceName: 'Microsoft.Web/serverFarms' } }]
        }
      }
      {
        name: 'bd'
        properties: {
          addressPrefix: '10.40.2.0/24'
          delegations: [{ name: 'bd', properties: { serviceName: 'Microsoft.DBforPostgreSQL/flexibleServers' } }]
        }
      }
    ]
  }
}

resource dnsBd 'Microsoft.Network/privateDnsZones@2024-06-01' = {
  name: '${nome}.private.postgres.database.azure.com'
  location: 'global'
  tags: etiquetas
}

resource dnsBdLigacao 'Microsoft.Network/privateDnsZones/virtualNetworkLinks@2024-06-01' = {
  parent: dnsBd
  name: 'rede'
  location: 'global'
  properties: {
    registrationEnabled: false
    virtualNetwork: { id: rede.id }
  }
}

// ---------------------------------------------------------------- PostgreSQL

resource bd 'Microsoft.DBforPostgreSQL/flexibleServers@2024-08-01' = {
  name: '${nome}-bd-${sufixo}'
  location: localizacao
  tags: etiquetas
  sku: producao ? { name: 'Standard_D2ds_v5', tier: 'GeneralPurpose' } : { name: 'Standard_B1ms', tier: 'Burstable' }
  properties: {
    version: '17'
    administratorLogin: administradorBd
    administratorLoginPassword: senhaAdministradorBd
    storage: { storageSizeGB: producao ? 64 : 32, autoGrow: 'Enabled' }
    backup: { backupRetentionDays: producao ? 35 : 7, geoRedundantBackup: 'Disabled' }
    highAvailability: { mode: producao ? 'ZoneRedundant' : 'Disabled' }
    // Sem acesso público: só pela rede da app.
    network: {
      delegatedSubnetResourceId: '${rede.id}/subnets/bd'
      privateDnsZoneArmResourceId: dnsBd.id
      publicNetworkAccess: 'Disabled'
    }
    authConfig: { passwordAuth: 'Enabled', activeDirectoryAuth: 'Disabled' }
  }
  dependsOn: [dnsBdLigacao]
}

resource bdWhoo 'Microsoft.DBforPostgreSQL/flexibleServers/databases@2024-08-01' = {
  parent: bd
  name: 'whoo'
  properties: { charset: 'UTF8', collation: 'en_US.utf8' }
}

// Ligações cifradas obrigatórias.
resource bdTls 'Microsoft.DBforPostgreSQL/flexibleServers/configurations@2024-08-01' = {
  parent: bd
  name: 'require_secure_transport'
  properties: { value: 'on', source: 'user-override' }
}

// ---------------------------------------------------------------- Key Vault

resource cofre 'Microsoft.KeyVault/vaults@2023-07-01' = {
  name: take('${prefixo}${ambiente}kv${sufixo}', 24)
  location: localizacao
  tags: etiquetas
  properties: {
    tenantId: tenantId
    sku: { family: 'A', name: 'standard' }
    enableRbacAuthorization: true
    enableSoftDelete: true
    softDeleteRetentionInDays: 90
    enablePurgeProtection: true
    publicNetworkAccess: 'Enabled'
    networkAcls: { defaultAction: 'Allow', bypass: 'AzureServices' }
  }
}

// Os valores dos segredos não estão aqui: criam-se à mão no Key Vault (ver infra/README.md).
var segredos = {
  DATABASE_URL: 'whoo-database-url'
  WHOO_SEGREDO_COOKIES: 'whoo-segredo-cookies'
  ENTRA_CLIENT_SECRET: 'whoo-entra-client-secret'
}

// ---------------------------------------------------------------- App Service

resource plano 'Microsoft.Web/serverfarms@2024-04-01' = {
  name: '${nome}-plano'
  location: localizacao
  tags: etiquetas
  kind: 'linux'
  sku: producao ? { name: 'P1v3', tier: 'PremiumV3' } : { name: 'B1', tier: 'Basic' }
  properties: { reserved: true }
}

var enderecoApp = empty(urlPublica) ? 'https://${nome}-${sufixo}.azurewebsites.net' : urlPublica

resource app 'Microsoft.Web/sites@2024-04-01' = {
  name: '${nome}-${sufixo}'
  location: localizacao
  tags: etiquetas
  kind: 'app,linux'
  identity: { type: 'SystemAssigned' }
  properties: {
    serverFarmId: plano.id
    httpsOnly: true
    virtualNetworkSubnetId: '${rede.id}/subnets/app'
    vnetRouteAllEnabled: true
    clientAffinityEnabled: false
    siteConfig: {
      linuxFxVersion: 'NODE|24-lts'
      appCommandLine: 'node apps/api/dist/principal.js'
      alwaysOn: true
      http20Enabled: true
      minTlsVersion: '1.2'
      ftpsState: 'Disabled'
      healthCheckPath: '/api/v1/saude'
      appSettings: [
        { name: 'NODE_ENV', value: 'production' }
        { name: 'WHOO_PORTA', value: '8080' }
        { name: 'WEBSITES_PORT', value: '8080' }
        { name: 'WHOO_URL_WEB', value: enderecoApp }
        { name: 'WHOO_PASTA_WEB', value: '/home/site/wwwroot/apps/web/dist' }
        { name: 'WHOO_DIRETORIO', value: 'graph' }
        { name: 'WHOO_NOTIFICACOES', value: 'desligado' }
        { name: 'ENTRA_TENANT_ID', value: tenantId }
        { name: 'ENTRA_CLIENT_ID', value: entraClientId }
        { name: 'ENTRA_REDIRECT_URI', value: '${enderecoApp}/api/v1/auth/callback' }
        { name: 'WHOO_ADMIN_INICIAL_OID', value: adminInicialOid }
        // Telemetria pelo agente do App Service: a app não traz SDK (sem dependências novas).
        { name: 'APPLICATIONINSIGHTS_CONNECTION_STRING', value: insights.properties.ConnectionString }
        { name: 'ApplicationInsightsAgent_EXTENSION_VERSION', value: '~3' }
        { name: 'SCM_DO_BUILD_DURING_DEPLOYMENT', value: 'false' }
        // Segredos: referências ao Key Vault, lidas com a identidade da app.
        { name: 'DATABASE_URL', value: '@Microsoft.KeyVault(VaultName=${cofre.name};SecretName=${segredos.DATABASE_URL})' }
        { name: 'WHOO_SEGREDO_COOKIES', value: '@Microsoft.KeyVault(VaultName=${cofre.name};SecretName=${segredos.WHOO_SEGREDO_COOKIES})' }
        { name: 'ENTRA_CLIENT_SECRET', value: '@Microsoft.KeyVault(VaultName=${cofre.name};SecretName=${segredos.ENTRA_CLIENT_SECRET})' }
      ]
    }
  }
}

// Registos do App Service no Log Analytics (sem corpos de pedidos).
resource appDiagnostico 'Microsoft.Insights/diagnosticSettings@2021-05-01-preview' = {
  name: 'registos'
  scope: app
  properties: {
    workspaceId: registos.id
    logs: [
      { category: 'AppServiceConsoleLogs', enabled: true }
      { category: 'AppServiceHTTPLogs', enabled: true }
    ]
  }
}

// ---------------------------------------------------------------- acessos ao Key Vault

var papelLeitorSegredos = '4633458b-17de-408a-b874-0445c86b69e6' // Key Vault Secrets User
var papelGestorSegredos = 'b86a8fe4-44ce-4948-aee5-eccb2c155cd7' // Key Vault Secrets Officer

resource appLeSegredos 'Microsoft.Authorization/roleAssignments@2022-04-01' = {
  name: guid(cofre.id, app.id, papelLeitorSegredos)
  scope: cofre
  properties: {
    principalId: app.identity.principalId
    principalType: 'ServicePrincipal'
    roleDefinitionId: subscriptionResourceId('Microsoft.Authorization/roleDefinitions', papelLeitorSegredos)
  }
}

resource adminsGeremSegredos 'Microsoft.Authorization/roleAssignments@2022-04-01' = {
  name: guid(cofre.id, grupoAdministradoresId, papelGestorSegredos)
  scope: cofre
  properties: {
    principalId: grupoAdministradoresId
    principalType: 'Group'
    roleDefinitionId: subscriptionResourceId('Microsoft.Authorization/roleDefinitions', papelGestorSegredos)
  }
}

output enderecoApp string = enderecoApp
output nomeApp string = app.name
output nomeCofre string = cofre.name
output servidorBd string = bd.properties.fullyQualifiedDomainName
