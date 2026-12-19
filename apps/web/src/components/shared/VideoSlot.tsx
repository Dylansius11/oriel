"use client";

import { useEffect, useRef, useState } from "react";
import type { ArtId, ArtManifest } from "../../lib/art-catalog";
import { cn } from "../../lib/cn";
import type { VideoId, VideoManifest } from "../../lib/video-resolve";
import { Art } from "../ui/Art";

export interface VideoSlotProps {
  id: VideoId;
  posterArtId: ArtId;
  artManifest: ArtManifest;
  videoManifest?: VideoManifest;
  fill?: boolean;
  sizes?: string;
  className?: string;
  posterClassName?: string;
  videoClassName?: string;
}

/**
 * Optional founder video loop slot (V01, V02, V03 per revamp-v2 section 10).
 * Always renders poster art cleanly; mounts <video> only when the file exists
 * in public/video/, muted, playsInline, preload="none", played only in viewport
 * via IntersectionObserver, and paused under reduced motion or Save-Data.
 */
export function VideoSlot({
  id,
  posterArtId,
  artManifest,
  videoManifest,
  fill = false,
  sizes,
  className,
  posterClassName,
  videoClassName,
}: VideoSlotProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [videoReady, setVideoReady] = useState(false);
  const [videoFailed, setVideoFailed] = useState(false);

  const sources = videoManifest?.[id];
  const hasVideo = Boolean(sources && (sources.mp4 || sources.webm) && !videoFailed);

  useEffect(() => {
    if (!hasVideo) return;
    const video = videoRef.current;
    const container = containerRef.current;
    if (!video || !container) return;

    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const conn = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection;
    if (reduced || conn?.saveData) return;

    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry) return;
        if (entry.isIntersecting) {
          void video.play().catch(() => {
            // Autoplay rejected; poster remains cleanly visible
          });
        } else {
          video.pause();
        }
      },
      { threshold: 0.15 },
    );

    observer.observe(container);
    return () => {
      observer.disconnect();
      video.pause();
    };
  }, [hasVideo]);

  return (
    <div
      ref={containerRef}
      data-video-slot={id}
      className={cn("relative", fill && "h-full w-full", className)}
    >
      <Art
        id={posterArtId}
        manifest={artManifest}
        fill={fill}
        sizes={sizes}
        className={cn(
          posterClassName,
          videoReady && "opacity-0 transition-opacity duration-500",
        )}
      />

      {hasVideo && sources && (
        <video
          ref={videoRef}
          muted
          playsInline
          loop
          preload="none"
          tabIndex={-1}
          onCanPlay={() => setVideoReady(true)}
          onError={() => setVideoFailed(true)}
          className={cn(
            "pointer-events-none absolute inset-0 h-full w-full object-cover transition-opacity duration-500",
            videoReady ? "opacity-100" : "opacity-0",
            videoClassName,
          )}
        >
          {sources.webm && <source src={sources.webm} type="video/webm" />}
          {sources.mp4 && <source src={sources.mp4} type="video/mp4" />}
        </video>
      )}
    </div>
  );
}
