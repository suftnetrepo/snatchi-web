'use client';

import { useState } from 'react';

const DEFAULT_AVATAR = '/img/blank.png';

function AvatarImage({ src, alt = '', ...rest }) {
  const [failedSrc, setFailedSrc] = useState(null);
  const resolvedSrc = !src || failedSrc === src ? DEFAULT_AVATAR : src;

  return <img {...rest} src={resolvedSrc} alt={alt} onError={() => setFailedSrc(src)} />;
}

export default AvatarImage;
