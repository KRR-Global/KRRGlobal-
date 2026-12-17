import { useEffect, useState } from 'react';
import { fetchAuthenticatedBlob } from '../../api';

interface AuthImageProps {
  src?: string | null;
  alt: string;
  className?: string;
  fallback?: React.ReactNode;
}

export function AuthImage({ src, alt, className = '', fallback = null }: AuthImageProps) {
  const [resolvedUrl, setResolvedUrl] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let active = true;
    let createdBlob: string | null = null;
    setFailed(false);

    if (!src) {
      setResolvedUrl(null);
      return;
    }

    // Public assets and data URLs can render directly without Bearer fetch
    if (src.startsWith('/api/public/') || src.startsWith('data:') || src.startsWith('/assets/')) {
      setResolvedUrl(src);
      return;
    }

    fetchAuthenticatedBlob(src)
      .then(({ blobUrl }) => {
        if (!active) {
          URL.revokeObjectURL(blobUrl);
          return;
        }
        createdBlob = blobUrl;
        setResolvedUrl(blobUrl);
      })
      .catch(() => {
        if (active) {
          setResolvedUrl(null);
          setFailed(true);
        }
      });

    return () => {
      active = false;
      if (createdBlob) {
        URL.revokeObjectURL(createdBlob);
      }
    };
  }, [src]);

  if (!src || failed || !resolvedUrl) {
    return <>{fallback}</>;
  }

  return <img src={resolvedUrl} alt={alt} className={className} onError={() => setFailed(true)} />;
}
