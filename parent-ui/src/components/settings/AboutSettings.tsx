import { t } from '@/i18n';
import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { api } from '@/api';
import DeviceUpdateSection from '@/components/device/DeviceUpdateSection';
import { LanguageSelect } from '@/components/LanguageSelect';
import { SaveStatus } from '@/components/ui/save-status';
import { mutationSaveState } from '@/components/settings/save-state';
import { normalizeLanguageSetting, useI18n, type LanguageSetting } from '@/i18n';
import { ListGroup, ListRow } from '@/components/ui/list';

/** 更新与关于：版本与更新、界面语言。 */
export default function AboutSettings({
  sessionId,
  device,
  localOnly,
  languageSetting,
}: {
  sessionId: number;
  device?: any;
  localOnly: boolean;
  languageSetting?: string;
}) {
  const client = useQueryClient();
  const { setLanguage } = useI18n();
  const [promptSaving, setPromptSaving] = useState(false);
  const deviceQuery = useQuery({ queryKey: ['device', sessionId], queryFn: () => api('/api/device'), refetchInterval: 15000 });
  const deviceData = deviceQuery.data ?? device;
  const effectiveLocalOnly = localOnly || !!deviceData?.localOnly;

  const language = useMutation({
    mutationFn: (next: LanguageSetting) => api('/api/config', 'PUT', { language: next }),
    onSuccess: (_, next) => {
      setLanguage(next);
      client.invalidateQueries({ queryKey: ['state', sessionId] });
      client.invalidateQueries({ queryKey: ['device', sessionId] });
    },
    onError: (e: any) => toast.error(e.message),
  });
  const state = promptSaving ? 'saving' : mutationSaveState(language);

  return (
    <ListGroup id="setting-about" status={<SaveStatus state={state} />}>
      <DeviceUpdateSection
        sessionId={sessionId}
        deviceData={effectiveLocalOnly ? { ...deviceData, localOnly: true } : deviceData}
        onSaveState={setPromptSaving}
      />
      <ListRow id="setting-language" title={t('settings.language.label')}>
        <LanguageSelect value={normalizeLanguageSetting(languageSetting)} disabled={language.isPending} onChange={next => language.mutate(next)} />
      </ListRow>
    </ListGroup>
  );
}
