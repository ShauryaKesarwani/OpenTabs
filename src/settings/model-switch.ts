import { browser } from 'wxt/browser';
import { z } from '../protocol/schema';
import { listProviderModels, modelSupport, type CatalogModel } from '../providers/model-catalog';
import { getProviderSettings, saveProviderSettings } from './provider';

const request = z.discriminatedUnion('type', [
  z.strictObject({ type: z.literal('models-list') }),
  z.strictObject({ type: z.literal('models-use'), model: z.string().min(1).max(200) }),
]);
export type ModelChoice = { id: string; sees?: boolean };

// Lets the panel change the chat model without opening Settings. The key never leaves the background.
export function installModelSwitch() {
  let cache: { baseUrl: string; apiKey: string; at: number; models: CatalogModel[] } | undefined;
  async function models() {
    const settings = await getProviderSettings();
    if (!settings) return { error: 'Set up a provider first.' };
    const { baseUrl, apiKey, model } = settings;
    if (!cache || cache.baseUrl !== baseUrl || cache.apiKey !== apiKey || Date.now() - cache.at > 600_000) {
      const reply = await listProviderModels(settings);
      if ('error' in reply) return { error: 'This provider did not list its models. Change the model in Settings.' };
      cache = { baseUrl, apiKey, at: Date.now(), models: reply.models };
    }
    return { settings, current: model, models: cache.models };
  }
  browser.runtime.onMessage.addListener((message: unknown, sender, respond) => {
    if (sender.id !== browser.runtime.id || sender.frameId !== 0 || !sender.tab || !sender.url || !/^https?:\/\//.test(sender.url)) return;
    const data = request.safeParse(message).data;
    if (!data) return;
    void models().then(async result => {
      if ('error' in result) return result;
      if (data.type === 'models-list') {
        // Speech and embedding models cannot chat.
        return { current: result.current, models: result.models.filter(item => !item.stt && !item.tts && !/embed|whisper|tts|rerank|moderation/i.test(item.id))
          .slice(0, 600).map((item): ModelChoice => ({ id: item.id, sees: modelSupport(result.settings.baseUrl, item, 'imageInput')?.supported })) };
      }
      const chosen = result.models.find(item => item.id === data.model);
      if (!chosen) return { error: 'That model is no longer listed.' };
      await saveProviderSettings({ ...result.settings, model: chosen.id, chatMetadata: chosen });
      return { current: chosen.id };
    }).then(respond, () => respond({ error: 'Could not change the model.' }));
    return true;
  });
}
