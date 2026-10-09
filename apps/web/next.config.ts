export default {
  poweredByHeader: false,
  experimental: {proxyClientMaxBodySize: '6mb'},
  async rewrites() {return [{source: '/api/:path*', destination: `http://127.0.0.1:${process.env.API_PORT || 4000}/api/:path*`}];},
};
