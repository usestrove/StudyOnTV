import { t } from '@/i18n';
import { useEffect, useRef, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { LoaderCircle } from 'lucide-react';
import { toast } from 'sonner';
import { api, isRemoteRelayMode } from '@/api';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  canOfferRemoteRelay,
  isRemoteRelayPromptDismissed,
  markRemoteRelayPromptDismissed,
  parentBridge,
  syncRemoteRelayToParentApp,
  type RelayState,
} from './DeviceRemoteRelaySection';

/**
 * 家长端 App 局域网打开设备后台时：
 * - 已开启远程控制：静默同步加密配对凭据到家长端 App；
 * - 未开启且设备支持远程控制：弹窗询问是否一键开启，避免家长出门后连不上设备。
 */
export default function RemoteRelayPromptDialog({
  sessionId,
  device,
}: {
  sessionId: number;
  device?: any;
}) {
  const client = useQueryClient();
  const checkedRef = useRef('');
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!device || device.localOnly || !parentBridge() || isRemoteRelayMode()) return;
    const key = `${sessionId}:${device.id || device.deviceId || ''}:${device.name || ''}:${device.version || ''}`;
    if (checkedRef.current === key) return;
    checkedRef.current = key;
    let canceled = false;
    api('/api/remote-relay')
      .then((res: RelayState) => {
        if (canceled) return;
        client.setQueryData(['remote-relay', sessionId], res);
        syncRemoteRelayToParentApp(res, device);
        if (
          res &&
          res.enabled === false &&
          canOfferRemoteRelay(res) &&
          !isRemoteRelayPromptDismissed(device)
        ) {
          setOpen(true);
        }
      })
      .catch(() => {});
    return () => {
      canceled = true;
    };
  }, [client, sessionId, device?.localOnly, device?.id, device?.deviceId, device?.name, device?.version]);

  const enable = useMutation({
    mutationFn: () => api('/api/remote-relay', 'PUT', { enabled: true }),
    onSuccess: (next: RelayState) => {
      client.setQueryData(['remote-relay', sessionId], next);
      syncRemoteRelayToParentApp(next, device);
      setOpen(false);
      toast.success(t('device.remotePromptEnabled'));
    },
    onError: (err: any) => {
      toast.error(err?.message || t('device.t223'));
    },
  });

  const dismiss = () => {
    if (enable.isPending) return;
    markRemoteRelayPromptDismissed(device);
    setOpen(false);
  };

  return (
    <Dialog
      open={open}
      onOpenChange={nextOpen => {
        if (!nextOpen) dismiss();
      }}
    >
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>{t('device.remotePromptTitle')}</DialogTitle>
          <DialogDescription>{t('device.remotePromptDesc')}</DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button type="button" variant="ghost" disabled={enable.isPending} onClick={dismiss}>
            {t('device.remotePromptLater')}
          </Button>
          <Button type="button" disabled={enable.isPending} onClick={() => enable.mutate()}>
            {enable.isPending && <LoaderCircle className="animate-spin" />}
            {t('device.remotePromptEnable')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
