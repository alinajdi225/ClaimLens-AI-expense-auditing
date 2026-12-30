import { useEffect, useState } from 'react';
import { FileText, ImageOff } from 'lucide-react';
import { fetchReceiptBlob } from '../lib/api';
import { Spinner } from './ui';

export default function ReceiptPreview({ claimId, mimeType, fileName }) {
  const [url, setUrl] = useState(null);
  const [error, setError] = useState(false);

  useEffect(() => {
    let objectUrl;
    let cancelled = false;
    fetchReceiptBlob(claimId)
      .then((blob) => {
        if (cancelled) return;
        objectUrl = URL.createObjectURL(blob);
        setUrl(objectUrl);
      })
      .catch(() => !cancelled && setError(true));
    return () => {
      cancelled = true;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [claimId]);

  if (error) {
    return (
      <div className="flex h-72 flex-col items-center justify-center gap-2 text-sm text-slate-500">
        <ImageOff className="h-6 w-6" aria-hidden /> Receipt could not be loaded
      </div>
    );
  }
  if (!url) {
    return (
      <div className="flex h-72 items-center justify-center">
        <Spinner />
      </div>
    );
  }
  if (mimeType === 'application/pdf') {
    return (
      <div className="space-y-2">
        <iframe title="Receipt PDF" src={url} className="h-[520px] w-full rounded-lg border border-slate-200" />
        <a href={url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-xs text-brand-600 hover:underline">
          <FileText className="h-3.5 w-3.5" aria-hidden /> Open {fileName}
        </a>
      </div>
    );
  }
  return (
    <a href={url} target="_blank" rel="noreferrer" className="block">
      <img src={url} alt={`Receipt ${fileName}`} className="mx-auto max-h-[560px] rounded-lg border border-slate-200 object-contain" />
    </a>
  );
}
