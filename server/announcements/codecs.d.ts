declare module 'pngjs' {
  export class PNG {
    width: number;
    height: number;
    data: Buffer;
    constructor(options: { width: number; height: number });
    static sync: {
      read(buffer: Buffer): PNG;
      write(png: PNG): Buffer;
    };
  }
}

declare module 'jpeg-js' {
  interface DecodedJpeg {
    width: number;
    height: number;
    data: Uint8Array;
  }
  interface JpegModule {
    decode(buffer: Buffer | Uint8Array, options?: {
      maxResolutionInMP?: number;
      useTArray?: boolean;
      formatAsRGBA?: boolean;
    }): DecodedJpeg;
    encode(image: { data: Buffer | Uint8Array; width: number; height: number }, quality?: number): {
      data: Buffer;
      width: number;
      height: number;
    };
  }
  const jpeg: JpegModule;
  export default jpeg;
}
