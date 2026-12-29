export type StreamQuality = 0 | 1;

export type CameraSettings = {
  id: string;
  name: string;
  ip: string;
  username: string;
  password: string;
  stream: StreamQuality;
};

export type CameraForm = Pick<CameraSettings, 'name' | 'ip' | 'username' | 'password'>;

export type FullscreenMode = 'single' | 'grid';
