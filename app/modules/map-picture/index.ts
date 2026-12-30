import { requireOptionalNativeModule } from 'expo';

export interface MapPictureModule {
  /** The map around this position, as an address that an image can show. */
  draw(request: { style: string; latitude: number; longitude: number; zoom: number; width: number; height: number }): Promise<string>;
}

// Null where the app runs without its own Android code.
export default requireOptionalNativeModule<MapPictureModule>('PizzicatoMapPicture');
