import { withEve } from "eve/next";


const nextConfig = {
  reactStrictMode: true,
  distDir: process.env.NEXT_DIST_DIR ?? ".next",
};

export default withEve(nextConfig);
