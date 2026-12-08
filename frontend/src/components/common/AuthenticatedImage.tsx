import React, { useState, useEffect } from 'react';
import { useAuth } from '../../context/AuthContext';
import { Loader2, ImageOff } from 'lucide-react';

export const AuthenticatedImage: React.FC<{
  src: string;
  alt: string;
  className?: string;
}> = ({ src, alt, className = '' }) => {
  const { apiFetch } = useAuth();
  const [objectUrl, setObjectUrl] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let active = true;
    let urlToRevoke: string | null = null;

    async function load() {
      if (!src) return;
      try {
        const blob = await apiFetch<Blob>(src, { responseType: 'blob' });
        if (!active) return;
        urlToRevoke = URL.createObjectURL(blob);
        setObjectUrl(urlToRevoke);
      } catch {
        if (active) setFailed(true);
      }
    }
    load();

    return () => {
      active = false;
      if (urlToRevoke) URL.revokeObjectURL(urlToRevoke);
    };
  }, [src, apiFetch]);

  if (failed) {
    return (
      <div className={`flex flex-col items-center justify-center bg-slate-900 text-slate-400 text-xs p-4 ${className}`}>
        <ImageOff className="w-5 h-5 mb-1" />
        <span>Image unavailable</span>
      </div>
    );
  }

  if (!objectUrl) {
    return (
      <div className={`flex items-center justify-center bg-slate-900 text-slate-400 ${className}`}>
        <Loader2 className="w-5 h-5 animate-spin text-[#00E599]" />
      </div>
    );
  }

  return <img src={objectUrl} alt={alt} className={className} />;
};
