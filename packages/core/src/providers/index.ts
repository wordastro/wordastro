export {
  MAX_MANIFEST_PROVIDES,
  manifestProvidesSchema,
  type NativeProvides,
  nativeProvidesSchema,
  type ResolvedProvide,
  registerPluginProviders,
  unregisterPluginProviders,
  validateProvides,
} from "./provides.ts"
export {
  CORE_MAILER_ID,
  createProviderRegistry,
  PROVIDER_CALL_LIMIT,
  type ProviderBinding,
  type ProviderImpl,
  type ProviderLogger,
  type ProviderRegistry,
  type ProviderRegistryOptions,
  providerRegistryFor,
} from "./registry.ts"
