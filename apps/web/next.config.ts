export default {
  poweredByHeader: false,
  // Search URLs can contain personal data in older clients.
  logging: {incomingRequests: false},
  experimental: {proxyClientMaxBodySize: '6mb'},
  async rewrites() {return [{source: '/api/:path*', destination: `http://127.0.0.1:${process.env.API_PORT || 4000}/api/:path*`}];},
};
