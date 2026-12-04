"use client";

import { useEffect, useRef } from "react";
import Cropper from "cropperjs";
import "cropperjs/dist/cropper.css";

/**
 * Full-screen image cropper. Wraps cropperjs (v1, framework-agnostic) so it
 * works on React 19 without the react-cropper peer-dependency friction. The
 * crop box is locked to the given aspect ratio and exported at a fixed output
 * size — mirroring the RN app's expo-image-picker `allowsEditing` + `aspect`,
 * so channel avatars come out square, covers 16:9, and video thumbnails
 * 16:9 / 9:16.
 */
export function ImageCropper({
  src,
  aspectRatio,
  output,
  title = "Crop image",
  hint = "Drag to reposition, pinch or scroll to zoom. The frame is locked to the required shape.",
  onCancel,
  onApply,
}: {
  src: string;
  aspectRatio: number;
  output: { width: number; height: number };
  title?: string;
  hint?: string;
  onCancel: () => void;
  onApply: (dataUrl: string) => void;
}) {
  const imgRef = useRef<HTMLImageElement>(null);
  const cropperRef = useRef<Cropper | null>(null);

  // (Re)create the cropper whenever the source image changes.
  useEffect(() => {
    const img = imgRef.current;
    if (!img) return;
    const cropper = new Cropper(img, {
      aspectRatio,
      viewMode: 1,
      autoCropArea: 1,
      background: false,
      responsive: true,
      movable: true,
      zoomable: true,
      checkOrientation: true,
    });
    cropperRef.current = cropper;
    return () => {
      cropper.destroy();
      cropperRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [src]);

  // Switching orientation re-locks the crop box without reloading the image.
  useEffect(() => {
    cropperRef.current?.setAspectRatio(aspectRatio);
  }, [aspectRatio]);

  const apply = () => {
    const cropper = cropperRef.current;
    if (!cropper) return;
    const canvas = cropper.getCroppedCanvas({
      width: output.width,
      height: output.height,
      imageSmoothingEnabled: true,
      imageSmoothingQuality: "high",
    });
    onApply(canvas.toDataURL("image/jpeg", 0.9));
  };

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-black">
      <div className="flex items-center justify-between px-4 py-3">
        <button
          type="button"
          onClick={onCancel}
          className="text-sm font-semibold text-white/80"
        >
          Cancel
        </button>
        <span className="text-sm font-semibold text-white">{title}</span>
        <button
          type="button"
          onClick={apply}
          className="rounded-lg bg-primary px-4 py-1.5 text-sm font-bold text-white"
        >
          Apply
        </button>
      </div>
      <div className="relative flex-1 overflow-hidden">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img ref={imgRef} src={src} alt="" className="block max-w-full" />
      </div>
      <p className="px-4 py-3 text-center text-xs text-white/60">{hint}</p>
    </div>
  );
}
