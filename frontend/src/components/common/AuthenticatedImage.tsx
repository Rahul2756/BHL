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
  const [retryKey, setRetryKey] = useState(0);

  useEffect(() => {
    let active = true;
    let urlToRevoke: string | null = null;

    setFailed(false);
    setObjectUrl(null);

    async function load() {
      if (!src) {
        if (active) setFailed(true);
        return;
      }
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
  }, [src, retryKey, apiFetch]);

  if (failed) {
    return (
      <div className={`flex flex-col items-center justify-center bg-slate-900 text-slate-400 text-xs p-4 gap-1.5 ${className}`}>
        <ImageOff className="w-5 h-5" />
        <span>Image unavailable</span>
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            setRetryKey((k) => k + 1);
          }}
          className="px-2 py-0.5 rounded bg-white/10 hover:bg-white/20 text-[10px] font-semibold text-slate-200 cursor-pointer"
        >
          Retry
        </button>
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
