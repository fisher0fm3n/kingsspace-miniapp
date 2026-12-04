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

  // (Re)create the cropper whenever the source image changes. cropperjs sizes
  // its viewport to the image element's box, so we must wait until the image
  // has loaded AND the layout has painted (one rAF) — otherwise the element is
  // 0×0 and cropperjs falls back to the image's natural size, collapsing to a
  // sliver / going off-screen on mobile.
  useEffect(() => {
    const img = imgRef.current;
    if (!img) return;
    let cropper: Cropper | null = null;
    let raf = 0;
    const init = () => {
      if (cropper || !imgRef.current) return;
      cropper = new Cropper(img, {
        aspectRatio,
        viewMode: 1,
        autoCropArea: 1,
        background: false,
        responsive: true,
        // On resize, rebuild a fresh max-size crop instead of rescaling the old one.
        restore: false,
        movable: true,
        zoomable: true,
        checkOrientation: true,
        // While cropperjs builds, the raw full-size image is briefly unclipped in
        // the DOM; on mobile that can transiently widen the layout viewport, so
        // the container gets measured far too wide (e.g. 1500px on a 375px
        // phone) and the crop box lands off-screen / the image shows zoomed in.
        // Once built it's clipped again, so on the next task check the
        // measurement and, if it's off, rebuild the layout: drop the crop box
        // (in viewMode 1 it sets the canvas's minimum size), re-measure, then
        // re-create it. (`this` here is the <img>, not the cropper — use the
        // closure.)
        ready() {
          setTimeout(() => {
            if (!cropper || cropperRef.current !== cropper) return;
            const internals = cropper as unknown as {
              container: HTMLElement;
              containerData: { width: number; height: number };
              resize: () => void; // cropperjs's (untyped) window-resize handler
            };
            const { container, containerData } = internals;
            if (
              Math.abs(container.offsetWidth - containerData.width) < 1 &&
              Math.abs(container.offsetHeight - containerData.height) < 1
            )
              return;
            cropper.clear();
            internals.resize();
            cropper.crop();
          }, 0);
        },
      });
      cropperRef.current = cropper;
    };
    const start = () => {
      raf = requestAnimationFrame(init);
    };
    if (img.complete && img.naturalWidth > 0) start();
    else img.addEventListener("load", start, { once: true });
    return () => {
      cancelAnimationFrame(raf);
      img.removeEventListener("load", start);
      cropper?.destroy();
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
    <div className="fixed inset-0 z-50 overflow-hidden bg-black">
      <div className="absolute inset-x-0 top-0 z-10 flex h-14 items-center justify-between px-4">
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
      {/* cropperjs measures THIS element (the image's parent) to size its
          viewport. It is positioned absolutely so its size comes only from the
          viewport — never from the image content — otherwise the wide source
          image feeds back into the width and cropperjs captures a wrong size,
          pushing the crop box off-screen. */}
      <div className="absolute inset-x-0 bottom-14 top-14 overflow-hidden">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img ref={imgRef} src={src} alt="" className="block h-full w-full" />
      </div>
      <p className="absolute inset-x-0 bottom-0 flex h-14 items-center justify-center px-4 text-center text-xs text-white/60">
        {hint}
      </p>
    </div>
  );
}
