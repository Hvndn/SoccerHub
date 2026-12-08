/** @type {import('next').NextConfig} */
const isDevCommand = process.argv.includes('dev');
const portIndex = process.argv.findIndex((arg) => arg === '-p' || arg === '--port');
const portFromArg = portIndex !== -1 ? process.argv[portIndex + 1] : undefined;
const activePort = isDevCommand ? (process.env.PORT || portFromArg) : undefined;

const nextConfig = {
  distDir: activePort ? `.next-${activePort}` : '.next',
  output: 'standalone',
  reactStrictMode: true,
  images: {
    remotePatterns: [
      {
        protocol: 'https',
        hostname: 'images.unsplash.com',
      },
      {
        protocol: 'https',
        hostname: 'img.vietqr.io',
      }
    ],
  },
  async rewrites() {
    const tabSlugs = [
      'trang-chu',
      'dat-san',
      'cho-keo',
      'giai-dau',
      'cong-dong',
      'cau-lac-bo',
      'dieu-hanh-giai',
      'ho-so',
      'quan-tri-san',
      'khoi-tao-san',
      'da-mon',
    ];
    return tabSlugs.map((slug) => ({
      source: `/${slug}`,
      destination: '/',
    }));
  },
};

module.exports = nextConfig;
