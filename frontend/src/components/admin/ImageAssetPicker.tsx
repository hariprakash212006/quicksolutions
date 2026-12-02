import React, { useState, useEffect, useCallback } from 'react';
import axios from 'axios';
import { X, Search, Loader2, Image as ImageIcon, Check, ChevronLeft, ChevronRight } from 'lucide-react';
import { getImageUrl } from '../../utils/imageUrl';

export interface StoredImageAsset {
  _id: string;
  hash: string;
  url: string;
  publicId: string;
  mimeType: string;
  width?: number;
  height?: number;
  size?: number;
  createdAt: string;
}

interface ImageAssetPickerProps {
  isOpen: boolean;
  onClose: () => void;
  onSelect: (asset: StoredImageAsset) => void;
  title?: string;
}

export const ImageAssetPicker: React.FC<ImageAssetPickerProps> = ({
  isOpen,
  onClose,
  onSelect,
  title = 'Choose Existing Image Asset',
}) => {
  const [assets, setAssets] = useState<StoredImageAsset[]>([]);
  const [loading, setLoading] = useState(false);
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [pages, setPages] = useState(1);
  const [total, setTotal] = useState(0);

  const fetchAssets = useCallback(async () => {
    if (!isOpen) return;
    setLoading(true);
    try {
      const res = await axios.get('/api/assets', {
        params: { page, limit: 24, q: search.trim() || undefined },
      });
      if (res.data.success) {
        setAssets(res.data.assets || []);
        setPages(res.data.pagination?.pages || 1);
        setTotal(res.data.pagination?.total || 0);
      }
    } catch (err) {
      console.error('Failed to load image assets:', err);
    } finally {
      setLoading(false);
    }
  }, [isOpen, page, search]);

  useEffect(() => {
    const timer = setTimeout(fetchAssets, 200);
    return () => clearTimeout(timer);
  }, [fetchAssets]);

  useEffect(() => {
    setPage(1);
  }, [search]);

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-[70] bg-slate-900/60 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div className="bg-white dark:bg-slate-900 rounded-t-3xl sm:rounded-3xl w-full sm:max-w-3xl border border-slate-200 dark:border-slate-800 shadow-2xl max-h-[88vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="p-4 sm:p-5 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-3">
          <div>
            <h3 className="font-bold text-sm sm:text-base text-slate-900 dark:text-white flex items-center gap-2">
              <ImageIcon className="w-4 h-4 text-brand-500" />
              {title}
            </h3>
            <p className="text-[11px] text-slate-400 mt-0.5">
              Reuse previously uploaded Cloudinary image assets ({total} stored)
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 flex items-center justify-center rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 transition"
          >
            <X className="w-4 h-4 text-slate-600 dark:text-slate-300" />
          </button>
        </div>

        {/* Search */}
        <div className="px-4 sm:px-5 py-3 border-b border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/30">
          <div className="relative">
            <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search by key, URL, or hash..."
              className="w-full pl-8 pr-3 py-2 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl focus:outline-none focus:ring-2 focus:ring-brand-500/30 text-slate-800 dark:text-slate-200"
            />
          </div>
        </div>

        {/* Grid */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5">
          {loading ? (
            <div className="flex items-center justify-center py-16 text-xs text-slate-400 gap-2">
              <Loader2 className="w-4 h-4 animate-spin text-brand-500" />
              Loading asset library...
            </div>
          ) : assets.length === 0 ? (
            <div className="text-center py-16 text-xs text-slate-500">
              No stored image assets found yet. Upload an image to populate the library.
            </div>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-5 gap-3">
              {assets.map((asset) => (
                <button
                  key={asset._id}
                  type="button"
                  onClick={() => {
                    onSelect(asset);
                    onClose();
                  }}
                  className="group relative rounded-xl overflow-hidden border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/50 hover:border-brand-500 transition text-left flex flex-col"
                >
                  <div className="aspect-square w-full bg-white dark:bg-slate-900 overflow-hidden relative">
                    <img
                      src={getImageUrl(asset.url)}
                      alt={asset.publicId}
                      loading="lazy"
                      className="w-full h-full object-contain p-1.5 group-hover:scale-105 transition-transform"
                    />
                    <div className="absolute inset-0 bg-brand-600/20 opacity-0 group-hover:opacity-100 transition flex items-center justify-center">
                      <span className="px-2 py-1 bg-brand-600 text-white text-[10px] font-bold rounded-lg flex items-center gap-1 shadow">
                        <Check className="w-3 h-3" /> Use
                      </span>
                    </div>
                  </div>
                  <div className="p-2 text-[10px] space-y-0.5 border-t border-slate-100 dark:border-slate-800">
                    <p className="font-mono text-slate-600 dark:text-slate-300 truncate">
                      {asset.hash.slice(0, 10)}...
                    </p>
                    <p className="text-slate-400">
                      {asset.width && asset.height ? `${asset.width}×${asset.height}` : 'WebP'}
                      {asset.size ? ` · ${Math.round(asset.size / 1024)}KB` : ''}
                    </p>
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Pagination */}
        {pages > 1 && (
          <div className="px-4 sm:px-5 py-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-xs">
            <span className="text-slate-400">
              Page {page} of {pages}
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 disabled:opacity-40"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button
                type="button"
                disabled={page >= pages}
                onClick={() => setPage((p) => Math.min(pages, p + 1))}
                className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 disabled:opacity-40"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
