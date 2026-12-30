const path = require('path');
const { getDefaultConfig } = require('expo/metro-config');
const { createProxyMiddleware } = require('http-proxy-middleware');

const projectRoot = __dirname;
const config = getDefaultConfig(projectRoot);
const assetPrefix = '@/assets/';

config.maxWorkers = 2;

const shipPreviewUrls =
  process.env.EXPO_PUBLIC_UI_PREVIEW === 'ui-preview' || process.env.NODE_ENV !== 'production';

/** IIS Express registers http://localhost:54048 only; LAN hostnames on the same port return 503. */
function resolveMetroApiProxyTarget() {
  const base = (
    process.env.EXPO_PUBLIC_API_BASE_URL?.trim() || 'https://api.jeepci.com'
  ).replace(/\/+$/, '');
  try {
    const url = new URL(base);
    if (url.port === '54048' && url.hostname !== 'localhost' && url.hostname !== '127.0.0.1') {
      return `http://localhost:${url.port}`;
    }
  } catch {
    // keep base
  }
  return base;
}

const liveApiBase = resolveMetroApiProxyTarget();
const apiProxy = createProxyMiddleware({
  target: liveApiBase,
  changeOrigin: true,
  secure: true,
});

config.server = {
  ...config.server,
  enhanceMiddleware: (middleware) => {
    return (req, res, next) => {
      if (req.url && req.url.startsWith('/api/')) {
        return apiProxy(req, res, next);
      }
      return middleware(req, res, next);
    };
  },
};

config.resolver.resolveRequest = (context, moduleName, platform) => {
  if (!shipPreviewUrls && /previewImageCatalog(?!\.stub)/.test(moduleName)) {
    return context.resolveRequest(
      context,
      moduleName.replace('previewImageCatalog', 'previewImageCatalog.stub'),
      platform,
    );
  }

  if (moduleName.startsWith(assetPrefix)) {
    const absolute = path.join(projectRoot, 'assets', moduleName.slice(assetPrefix.length));
    let relative = path.relative(path.dirname(context.originModulePath), absolute);
    relative = relative.split(path.sep).join('/');
    if (!relative.startsWith('.')) {
      relative = `./${relative}`;
    }
    return context.resolveRequest(context, relative, platform);
  }

  return context.resolveRequest(context, moduleName, platform);
};

module.exports = config;
