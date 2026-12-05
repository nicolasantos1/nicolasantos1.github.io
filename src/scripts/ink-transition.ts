import PaperWorker from "./ink/paper.worker?worker";

let cached:
  { size: string; url?: string; ready: Promise<string | null> } | undefined;

export function preparePaper(button: Element) {
  const { clientWidth: width, clientHeight: height } = document.documentElement;
  const bounds = button.getBoundingClientRect();
  const x = bounds.left + bounds.width / 2;
  const y = bounds.top + bounds.height / 2;
  const size = [width, height, x, y].join(",");
  if (cached?.size === size) return cached.ready;

  if (cached?.url) URL.revokeObjectURL(cached.url);

  // One field per viewport. During playback the browser advances the wetting
  // threshold directly on the snapshot, without transferring any more pixels.
  const ready = new Promise<string | null>((resolve) => {
    const worker = new PaperWorker();
    worker.onmessage = async ({ data }: MessageEvent<Blob | null>) => {
      worker.terminate();
      if (!data || cached?.ready !== ready) return resolve(null);
      const url = URL.createObjectURL(data);
      try {
        const paper = new Image();
        paper.src = url;
        await paper.decode();
        if (cached?.ready === ready) {
          cached.url = url;
          return resolve(url);
        }
      } catch {
        // Image decoding is optional for switching palettes.
      }
      URL.revokeObjectURL(url);
      resolve(null);
    };
    worker.onerror = () => {
      worker.terminate();
      resolve(null);
    };
    worker.postMessage({ width, height, x, y });
  });
  cached = { size, ready };
  return ready;
}

// Alpha is a clamped local absorption curve. Both palettes use the same
// increasing arrival threshold, so the new theme always grows from the source.
export function wettingMatrix(level: number) {
  const gain = 86;
  return `0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  ${(-gain * 2) / 3} ${-gain / 3} ${gain * level} 0 .5`;
}
