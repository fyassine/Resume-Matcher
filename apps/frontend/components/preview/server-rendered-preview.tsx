'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ZoomIn, ZoomOut, FileText, Loader2, RefreshCw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { type ResumeData } from '@/components/dashboard/resume-component';
import { type TemplateSettings } from '@/lib/types/template-settings';
import { type Locale } from '@/i18n/config';
import { PAGE_DIMENSIONS, mmToPx } from '@/lib/constants/page-dimensions';
import { useTranslations } from '@/lib/i18n';
import { fetchResumePreviewImages } from '@/lib/api/resume';

interface ServerRenderedPreviewProps {
  resumeId: string;
  resumeData: ResumeData;
  settings: TemplateSettings;
  locale?: Locale;
  photoUrl?: string;
  /** Debounce before re-rendering after an edit (ms). */
  debounceMs?: number;
}

const MIN_ZOOM = 0.4;
const MAX_ZOOM = 1.5;
const ZOOM_STEP = 0.1;
const INITIAL_ZOOM = 1.0;

/**
 * ServerRenderedPreview displays the resume as rendered by the backend's
 * headless Chromium (one PNG per page) — the exact same engine that produces the
 * downloaded PDF. This guarantees the in-app preview matches the PDF
 * page-for-page regardless of the user's browser engine (e.g. Safari/WebKit),
 * which the client-side React preview could not. Re-renders are debounced and
 * use the live (possibly unsaved) resume data.
 */
export function ServerRenderedPreview({
  resumeId,
  resumeData,
  settings,
  locale,
  photoUrl,
  debounceMs = 1000,
}: ServerRenderedPreviewProps) {
  const { t } = useTranslations();
  const containerRef = useRef<HTMLDivElement>(null);
  const [pages, setPages] = useState<string[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState(false);
  const [zoom, setZoom] = useState(INITIAL_ZOOM);
  const [autoZoom, setAutoZoom] = useState(true);

  // Guard against stale responses landing after a newer request started.
  const requestIdRef = useRef(0);

  // A stable signature of everything that affects the render, so we only
  // re-fetch when something meaningful changed (not on every parent re-render).
  const renderSignature = useMemo(
    () => JSON.stringify({ resumeId, resumeData, settings, locale, photoUrl }),
    [resumeId, resumeData, settings, locale, photoUrl]
  );

  const runRender = useCallback(async () => {
    const requestId = ++requestIdRef.current;
    setIsLoading(true);
    setError(false);
    try {
      const result = await fetchResumePreviewImages(
        resumeId,
        resumeData,
        settings,
        locale,
        photoUrl
      );
      if (requestId !== requestIdRef.current) return; // superseded
      setPages(result.pages);
      setIsLoading(false);
    } catch {
      if (requestId !== requestIdRef.current) return; // superseded
      setError(true);
      setIsLoading(false);
    }
  }, [resumeId, resumeData, settings, locale, photoUrl]);

  // Debounced render whenever the signature changes.
  useEffect(() => {
    const timer = setTimeout(() => {
      void runRender();
    }, debounceMs);
    return () => clearTimeout(timer);
    // runRender is recreated when its inputs change, which is captured by
    // renderSignature; depending on the signature avoids redundant timers.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [renderSignature, debounceMs]);

  // Auto-zoom to fit container width.
  const pageWidthPx = mmToPx(PAGE_DIMENSIONS[settings.pageSize].width);
  const calculateAutoZoom = useCallback(() => {
    if (!containerRef.current || !autoZoom) return;
    const containerWidth = containerRef.current.clientWidth - 48; // padding
    const optimalZoom = Math.min(containerWidth / pageWidthPx, MAX_ZOOM);
    setZoom(Math.max(MIN_ZOOM, Math.min(optimalZoom, INITIAL_ZOOM)));
  }, [autoZoom, pageWidthPx]);

  useEffect(() => {
    calculateAutoZoom();
    const handleResize = () => calculateAutoZoom();
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, [calculateAutoZoom]);

  const handleZoomIn = () => {
    setAutoZoom(false);
    setZoom((z) => Math.min(z + ZOOM_STEP, MAX_ZOOM));
  };
  const handleZoomOut = () => {
    setAutoZoom(false);
    setZoom((z) => Math.max(z - ZOOM_STEP, MIN_ZOOM));
  };

  const pageCount = pages.length;
  const displayWidth = pageWidthPx * zoom;

  return (
    <div className="flex flex-col h-full overflow-hidden">
      {/* Controls bar */}
      <div className="flex items-center justify-between px-4 py-2 border-b border-steel-grey bg-secondary shrink-0">
        <div className="flex items-center gap-2">
          <Button
            variant="ghost"
            size="icon"
            onClick={handleZoomOut}
            disabled={zoom <= MIN_ZOOM}
            className="h-8 w-8"
            aria-label={t('preview.zoomOut')}
            title={t('preview.zoomOut')}
          >
            <ZoomOut className="w-4 h-4" />
          </Button>
          <span className="font-mono text-xs w-12 text-center text-ink-soft">
            {Math.round(zoom * 100)}%
          </span>
          <Button
            variant="ghost"
            size="icon"
            onClick={handleZoomIn}
            disabled={zoom >= MAX_ZOOM}
            className="h-8 w-8"
            aria-label={t('preview.zoomIn')}
            title={t('preview.zoomIn')}
          >
            <ZoomIn className="w-4 h-4" />
          </Button>
        </div>

        <div className="flex items-center gap-2 text-ink-soft">
          {isLoading && <Loader2 className="w-4 h-4 animate-spin" />}
          <FileText className="w-4 h-4" />
          <span className="font-mono text-xs uppercase">
            {isLoading && pageCount === 0
              ? t('preview.rendering')
              : pageCount === 1
                ? t('preview.pageCountSingular', { count: pageCount })
                : t('preview.pageCountPlural', { count: pageCount })}
          </span>
        </div>
      </div>

      {/* Scrollable preview area */}
      <div
        ref={containerRef}
        data-theme="light"
        className="relative flex-1 overflow-auto bg-[#D5D5D0] p-6"
      >
        {error ? (
          <div className="flex flex-col items-center justify-center gap-3 h-full">
            <span className="font-mono text-xs text-ink-soft uppercase">
              {t('preview.renderError')}
            </span>
            <Button
              variant="outline"
              size="sm"
              onClick={() => void runRender()}
              className="gap-1.5"
            >
              <RefreshCw className="w-4 h-4" />
              {t('preview.retry')}
            </Button>
          </div>
        ) : pageCount === 0 && isLoading ? (
          <div className="flex flex-col items-center justify-center gap-3 h-full">
            <Loader2 className="w-6 h-6 animate-spin text-ink-soft" />
            <span className="font-mono text-xs text-ink-soft uppercase">
              {t('preview.rendering')}
            </span>
          </div>
        ) : (
          <div
            className={`flex flex-col items-center gap-4 transition-opacity ${
              isLoading ? 'opacity-60' : 'opacity-100'
            }`}
          >
            {pages.map((b64, index) => (
              <React.Fragment key={index}>
                {index > 0 && (
                  <div className="flex items-center gap-2 py-2">
                    <div className="h-px w-8 bg-steel-grey" />
                    <span className="font-mono text-[10px] text-steel-grey uppercase tracking-wider">
                      {t('preview.pageBreak')}
                    </span>
                    <div className="h-px w-8 bg-steel-grey" />
                  </div>
                )}
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={`data:image/png;base64,${b64}`}
                  alt={`Page ${index + 1}`}
                  width={displayWidth}
                  style={{ width: displayWidth, height: 'auto', display: 'block' }}
                  className="bg-white border-2 border-black shadow-sw-card"
                />
              </React.Fragment>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
