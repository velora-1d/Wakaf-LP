/// <reference path="../.astro/types.d.ts" />
/// <reference types="astro/client" />

interface ImportMetaEnv {
  readonly PUBLIC_META_PIXEL_ID?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}

interface Window {
  fbq?: (...args: any[]) => void;
  _fbq?: (...args: any[]) => void;
  __gvfMetaPixelInitialized?: boolean;
}

declare namespace astroHTML.JSX {
  interface IntrinsicElements {
    'blossom-carousel': any;
    'blossom-prev': any;
    'blossom-next': any;
    'blossom-dots': any;
    'blossom-dot': any;
  }
}

