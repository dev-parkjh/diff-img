import { groupPhotos, type PhotoFeatures } from './similarity';

self.onmessage = (event: MessageEvent<Array<{ id: string; features: PhotoFeatures }>>) => {
  self.postMessage(groupPhotos(event.data).map(group => group.map(photo => photo.id)));
};
