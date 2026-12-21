import { v2 as cloudinary } from 'cloudinary';

// Legacy NEXT_PUBLIC_* names remain as a fallback until Render is migrated to CLOUDINARY_*.
// They are read through dynamic lookups so Next.js never inlines the secret into a bundle.
const readFirst = (names) => {
  for (const name of names) {
    if (process.env[name]) return process.env[name];
  }
  return undefined;
};

const cloudName = () => readFirst(['CLOUDINARY_CLOUD_NAME', 'NEXT_PUBLIC_CLOUD_NAME']);
const apiKey = () => readFirst(['CLOUDINARY_API_KEY', 'NEXT_PUBLIC_CLOUD_API_KEY']);
const apiSecret = () => readFirst(['CLOUDINARY_API_SECRET', 'NEXT_PUBLIC_CLOUD_SECRETE']);

export const isCloudinaryConfigured = () => Boolean(cloudName() && apiKey() && apiSecret());

cloudinary.config({
  cloud_name: cloudName(),
  api_key: apiKey(),
  api_secret: apiSecret()
});

export { cloudinary };
