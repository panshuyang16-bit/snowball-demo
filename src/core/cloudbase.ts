import type { TrainingEvent } from './analytics';

let signedIn: Promise<void> | undefined;

async function getApp() {
  const env = import.meta.env.VITE_CLOUDBASE_ENV_ID;
  if (!env) {
    return undefined;
  }

  const { default: cloudbase } = await import('@cloudbase/js-sdk');
  const app = cloudbase.init({ env });
  signedIn ??= app
    .auth({ persistence: 'local' })
    .anonymousAuthProvider()
    .signIn()
    .then(() => undefined);
  await signedIn;
  return app;
}

export async function writeCloudbaseEvent(event: TrainingEvent): Promise<void> {
  const app = await getApp();
  if (!app) {
    return;
  }

  await app.database().collection('training_events').add(event);
}
