import { useCallback, useEffect, useRef, useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/atoms/dialog";
import { Button } from "@/components/atoms/button";
import { Label } from "@/components/atoms/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/atoms/select";
import { Loader2, MapPin, CheckCircle2, RotateCw } from "lucide-react";
import { useGeolocation, type Coordinates } from "@/hooks/ui/useGeolocation";
import { lgdApi } from "@/services/api";
import { toast } from "sonner";
import { Input } from "@/components/atoms/input";
import { useTranslation } from 'react-i18next';

export interface SubmissionLocation extends Coordinates {
  state: string;
  district: string;
  block: string;
  village: string;
}

interface LgdOption {
  code: string;
  name: string;
}

interface LocationCaptureModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onConfirm: (location: SubmissionLocation) => void;
}

export function LocationCaptureModal({
  open,
  onOpenChange,
  onConfirm,
}: LocationCaptureModalProps) {
  const { t } = useTranslation();
  const { getCurrentPosition } = useGeolocation();

  const [coords, setCoords] = useState<Coordinates | null>(null);
  const [coordsLoading, setCoordsLoading] = useState(false);
  const [coordsError, setCoordsError] = useState<string | null>(null);

  const [states, setStates] = useState<LgdOption[]>([]);
  const [districts, setDistricts] = useState<LgdOption[]>([]);
  const [blocks, setBlocks] = useState<LgdOption[]>([]);
  const [villages, setVillages] = useState<LgdOption[]>([]);

  const [stateCode, setStateCode] = useState("");
  const [districtCode, setDistrictCode] = useState("");
  const [blockCode, setBlockCode] = useState("");
  const [villageCode, setVillageCode] = useState("");

  const [manualState, setManualState] = useState(false);
  const [manualDistrict, setManualDistrict] = useState(false);
  const [manualBlock, setManualBlock] = useState(false);
  const [manualVillage, setManualVillage] = useState(false);

  const [statesLoading, setStatesLoading] = useState(false);
  const [districtsLoading, setDistrictsLoading] = useState(false);
  const [blocksLoading, setBlocksLoading] = useState(false);
  const [villagesLoading, setVillagesLoading] = useState(false);

  const [manualStateName, setManualStateName] = useState("");
  const [manualDistrictName, setManualDistrictName] = useState("");
  const [manualBlockName, setManualBlockName] = useState("");
  const [manualVillageName, setManualVillageName] = useState("");

  const [stateApiFailed, setStateApiFailed] = useState(false);
  const [districtApiFailed, setDistrictApiFailed] = useState(false);
  const [blockApiFailed, setBlockApiFailed] = useState(false);
  const [villageApiFailed, setVillageApiFailed] = useState(false);

  const MANUAL_VALUE = "__manual__";

  // Latest request id per level. Changing a parent bumps its children, so a slow reply for a
  // previous selection is ignored instead of overwriting the current list or loading state.
  const requestIds = useRef({ states: 0, districts: 0, blocks: 0, villages: 0 });
  const startRequest = (...levels: (keyof typeof requestIds.current)[]) => {
    levels.forEach((level) => (requestIds.current[level] += 1));
    return requestIds.current[levels[0]];
  };
  const isCurrent = (level: keyof typeof requestIds.current, id: number) => requestIds.current[level] === id;

  // ─── Auto-request geolocation once, right when the modal opens ───────────
  useEffect(() => {
    if (!open) return;
    setCoords(null);
    setCoordsLoading(true);
    setCoordsError(null);
    getCurrentPosition()
      .then((c) => setCoords(c))
      .catch((err) =>
        setCoordsError(
          err instanceof Error ? err.message : "Could not get your location",
        ),
      )
      .finally(() => setCoordsLoading(false));
  }, [open, getCurrentPosition]);

  // Loads the state list; also used by "Try again" when the first attempt fails.
  const loadStates = useCallback(() => {
    const requestId = startRequest("states");
    setStateApiFailed(false);
    setStatesLoading(true);
    lgdApi
      .getStates()
      .then((res) => {
        if (!isCurrent("states", requestId)) return;
        if (!res.states?.length) {
          setStateApiFailed(true);
          return;
        }
        setStates(res.states);
      })
      .catch(() => {
        if (!isCurrent("states", requestId)) return;
        setStateApiFailed(true);
        toast.error(t('locationCapture.couldNotLoadStates'));
      })
      .finally(() => {
        if (isCurrent("states", requestId)) setStatesLoading(false);
      });
  }, []);

  // ─── Load states when the modal opens ─────────────────────────────────────
  useEffect(() => {
    if (open) loadStates();
  }, [open, loadStates]);

  // ─── Reset the whole form each time the modal is opened fresh ────────────
  useEffect(() => {
    if (!open) return;
    startRequest("districts", "blocks", "villages");
    setStateCode("");
    setDistrictCode("");
    setBlockCode("");
    setVillageCode("");
    setDistricts([]);
    setBlocks([]);
    setVillages([]);
    setManualState(false);
    setManualDistrict(false);
    setManualBlock(false);
    setManualVillage(false);

    setManualStateName("");
    setManualDistrictName("");
    setManualBlockName("");
    setManualVillageName("");

    setDistrictApiFailed(false);
    setBlockApiFailed(false);
    setVillageApiFailed(false);
  }, [open]);

  function handleStateChange(code: string) {
    setStateCode(code);
    setDistrictCode("");
    setBlockCode("");
    setVillageCode("");
    setManualDistrict(false);
    setManualBlock(false);
    setManualVillage(false);

    setManualDistrictName("");
    setManualBlockName("");
    setManualVillageName("");

    setDistrictApiFailed(false);
    setBlockApiFailed(false);
    setVillageApiFailed(false);
    setDistricts([]);
    setBlocks([]);
    setVillages([]);
    setBlocksLoading(false);
    setVillagesLoading(false);
    setDistrictsLoading(true);
    const requestId = startRequest("districts", "blocks", "villages");
    lgdApi
      .getDistricts(code)
      .then((res) => {
        if (!isCurrent("districts", requestId)) return;
        if (!res.districts?.length) {
          setDistrictApiFailed(true);

          // No district code => block/village cannot be fetched
          setManualBlock(true);
          setManualVillage(true);

          return;
        }

        setDistricts(res.districts);
      })
      .catch(() => {
        if (!isCurrent("districts", requestId)) return;
        setDistrictApiFailed(true);

        // No district code => block/village must be manual
        setManualBlock(true);
        setManualVillage(true);

        toast.error(t('locationCapture.couldNotLoadDistricts'));
      })
      .finally(() => {
        if (isCurrent("districts", requestId)) setDistrictsLoading(false);
      });
  }

  function handleDistrictChange(code: string) {
    setDistrictCode(code);
    setBlockCode("");
    setVillageCode("");

    setManualBlock(false);
    setManualVillage(false);

    setManualBlockName("");
    setManualVillageName("");

    setBlockApiFailed(false);
    setVillageApiFailed(false);

    setBlocks([]);
    setVillages([]);
    setVillagesLoading(false);
    setBlocksLoading(true);
    const requestId = startRequest("blocks", "villages");
    lgdApi
      .getSubDistricts(code)
      .then((res) => {
        if (!isCurrent("blocks", requestId)) return;
        if (!res.subdistricts?.length) {
          setBlockApiFailed(true);
          setManualVillage(true);
          return;
        }

        setBlocks(res.subdistricts);
      })
      .catch(() => {
        if (!isCurrent("blocks", requestId)) return;
        setBlockApiFailed(true);
        setManualVillage(true);
        toast.error(t('locationCapture.couldNotLoadBlocks'));
      })
      .finally(() => {
        if (isCurrent("blocks", requestId)) setBlocksLoading(false);
      });
  }

  function handleBlockChange(code: string) {
    setBlockCode(code);
    setVillageCode("");

    setManualVillage(false);
    setManualVillageName("");

    setVillageApiFailed(false);

    setVillages([]);
    setVillagesLoading(true);
    const requestId = startRequest("villages");
    lgdApi
      .getVillages(code)
      .then((res) => {
        if (!isCurrent("villages", requestId)) return;
        if (!res.villages?.length) {
          setVillageApiFailed(true);
          return;
        }

        setVillages(res.villages);
      })
      .catch(() => {
        if (!isCurrent("villages", requestId)) return;
        setVillageApiFailed(true);
        toast.error(t('locationCapture.couldNotLoadVillages'));
      })
      .finally(() => {
        if (isCurrent("villages", requestId)) setVillagesLoading(false);
      });
  }

  // function handleConfirm() {
  //   if (!coords) {
  //     toast.error(
  //       "We need your location to continue — please allow location access.",
  //     );
  //     return;
  //   }
  //   const state = states.find((s) => s.code === stateCode)?.name;
  //   const district = districts.find((d) => d.code === districtCode)?.name;
  //   const block = blocks.find((b) => b.code === blockCode)?.name;
  //   const village = villages.find((v) => v.code === villageCode)?.name;
  //   if (!state || !district || !block || !village) {
  //     toast.error("Please select State, District, Block, and Village");
  //     return;
  //   }
  //   onConfirm({ ...coords, state, district, block, village });
  // }

  function handleConfirm() {
    if (!coords) {
      toast.error(
        t('locationCapture.weNeedYourLocation'),
      );
      return;
    }

    const state = manualState
      ? manualStateName.trim()
      : states.find((s) => s.code === stateCode)?.name;

    const district = manualDistrict
      ? manualDistrictName.trim()
      : districts.find((d) => d.code === districtCode)?.name;

    const block = manualBlock
      ? manualBlockName.trim()
      : blocks.find((b) => b.code === blockCode)?.name;

    const village = manualVillage
      ? manualVillageName.trim()
      : villages.find((v) => v.code === villageCode)?.name;

    if (!state || !district || !block || !village) {
      toast.error(t('locationCapture.pleaseProvideStateDistrict'));
      return;
    }

    onConfirm({
      ...coords,
      state,
      district,
      block,
      village,
    });
  }

  const canConfirm =
    !!coords &&
    (manualState ? !!manualStateName.trim() : !!stateCode) &&
    (manualDistrict ? !!manualDistrictName.trim() : !!districtCode) &&
    (manualBlock ? !!manualBlockName.trim() : !!blockCode) &&
    (manualVillage ? !!manualVillageName.trim() : !!villageCode);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className="flex max-h-[92dvh] flex-col gap-0 overflow-hidden p-0 sm:max-w-md [&>button]:hidden"
        onEscapeKeyDown={(e) => e.preventDefault()}
        onPointerDownOutside={(e) => e.preventDefault()}
        onInteractOutside={(e) => e.preventDefault()}
      >
        <DialogHeader className="items-center space-y-2 px-5 pb-4 pt-6 sm:px-6">
          <div className="flex h-11 w-11 items-center justify-center rounded-full bg-emerald-100 dark:bg-emerald-900/40">
            <MapPin className="h-5 w-5 text-emerald-600 dark:text-emerald-400" />
          </div>
          <DialogTitle className="text-center text-lg">{t('locationCapture.confirmYourLocation')}</DialogTitle>
          <DialogDescription className="max-w-xs text-center text-sm">{t('locationCapture.weNeedYourCurrent')}</DialogDescription>
        </DialogHeader>

        {/* Scrollable body, so the action buttons stay visible on small screens */}
        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-5 pb-4 sm:px-6">

        {/* Geolocation status — auto-fetched, no button */}
        <div
          className={`flex items-center gap-2.5 rounded-lg border px-3 py-2.5 text-sm ${
            coords
              ? "border-emerald-300 bg-emerald-50/40 text-emerald-700 dark:border-emerald-800 dark:bg-emerald-950/20 dark:text-emerald-300"
              : coordsError
                ? "border-rose-300 bg-rose-50/40 text-rose-700 dark:border-rose-800 dark:bg-rose-950/20 dark:text-rose-300"
                : "border-border-subtle bg-surface text-text-secondary"
          }`}
        >
          {coordsLoading ? (
            <Loader2 className="h-4 w-4 shrink-0 animate-spin" />
          ) : coords ? (
            <CheckCircle2 className="h-4 w-4 shrink-0" />
          ) : (
            <MapPin className="h-4 w-4 shrink-0" />
          )}
          <span className="min-w-0 flex-1">
            <span className="block font-medium">
              {coordsLoading
                ? t('locationCapture.gettingYourLocation')
                : coords
                  ? "Location captured"
                  : (coordsError ?? "Waiting for location access")}
            </span>
          </span>
          {coordsError && !coordsLoading && (
            <button
              type="button"
              onClick={() => {
                setCoordsLoading(true);
                setCoordsError(null);
                getCurrentPosition()
                  .then((c) => setCoords(c))
                  .catch((err) =>
                    setCoordsError(
                      err instanceof Error
                        ? err.message
                        : "Could not get your location",
                    ),
                  )
                  .finally(() => setCoordsLoading(false));
              }}
              className="text-xs font-semibold underline underline-offset-2"
            >{t('common.retry')}</button>
          )}
        </div>

        {/* ── Cascading LGD selects ── */}
        <div className="space-y-4">
          <div className="space-y-1.5">
            <Label>{t('auth.state')} <span className="text-rose-600" aria-hidden="true">*</span></Label>
            <Select
              value={manualState ? MANUAL_VALUE : stateCode}
              onValueChange={(value) => {
                if (value === MANUAL_VALUE) {
                  setManualState(true);
                  setStateCode("");

                  setManualDistrict(true);
                  setManualBlock(true);
                  setManualVillage(true);

                  setDistrictCode("");
                  setBlockCode("");
                  setVillageCode("");

                  setDistricts([]);
                  setBlocks([]);
                  setVillages([]);

                  return;
                }

                setManualState(false);
                handleStateChange(value);
              }}
              disabled={!coords || statesLoading}
            >
              <SelectTrigger>
                <SelectValue
                  placeholder={
                    !coords
                      ? t('locationCapture.waitingForLocation')
                      : statesLoading
                        ? "Loading..."
                        : "Select state"
                  }
                />
              </SelectTrigger>
              <SelectContent>
                {states.map((s) => (
                  <SelectItem key={s.code} value={s.code}>
                    {s.name}
                  </SelectItem>
                ))}
                {stateApiFailed && (
                  <SelectItem value={MANUAL_VALUE}>{t('locationCapture.enterStateManually')}</SelectItem>
                )}
              </SelectContent>
            </Select>

            {stateApiFailed && !statesLoading && !manualState && (
              <LoadErrorRetry label={t('locationCapture.states')} onRetry={() => loadStates()} />
            )}

            {manualState && (
              <Input
                value={manualStateName}
                onChange={(e) => setManualStateName(e.target.value)}
                placeholder={t('locationCapture.enterStateName')}
                className="mt-2"
              />
            )}
          </div>

          <div className="space-y-1.5">
            <Label>{t('auth.district')} <span className="text-rose-600" aria-hidden="true">*</span></Label>
            <Select
              value={manualDistrict ? MANUAL_VALUE : districtCode}
              onValueChange={(value) => {
                if (value === MANUAL_VALUE) {
                  setManualDistrict(true);
                  setDistrictCode("");

                  setManualBlock(true);
                  setManualVillage(true);

                  setBlockCode("");
                  setVillageCode("");

                  setBlocks([]);
                  setVillages([]);

                  return;
                }

                setManualDistrict(false);
                handleDistrictChange(value);
              }}
              disabled={(!stateCode && !manualState) || districtsLoading}
            >
              <SelectTrigger>
                <SelectValue
                  placeholder={
                    districtsLoading
                      ? t('common.loading')
                      : !stateCode && !manualState
                        ? "Select state first"
                        : "Select district"
                  }
                />
              </SelectTrigger>

              <SelectContent>
                {districts.map((d) => (
                  <SelectItem key={d.code} value={d.code}>
                    {d.name}
                  </SelectItem>
                ))}
                {districtApiFailed && (
                  <SelectItem value={MANUAL_VALUE}>{t('locationCapture.enterDistrictManually')}</SelectItem>
                )}
              </SelectContent>
            </Select>

            {districtApiFailed && !districtsLoading && !manualDistrict && !!stateCode && (
              <LoadErrorRetry label={t('locationCapture.districts')} onRetry={() => handleStateChange(stateCode)} />
            )}

            {manualDistrict && (
              <Input
                value={manualDistrictName}
                onChange={(e) => setManualDistrictName(e.target.value)}
                placeholder={t('locationCapture.enterDistrictName')}
              />
            )}
          </div>

          <div className="space-y-1.5">
            <Label>{t('block')} <span className="text-rose-600" aria-hidden="true">*</span></Label>
            <Select
              value={manualBlock ? MANUAL_VALUE : blockCode}
              onValueChange={(value) => {
                if (value === MANUAL_VALUE) {
                  setManualBlock(true);
                  setBlockCode("");

                  setManualVillage(true);
                  setVillageCode("");
                  setVillages([]);

                  return;
                }

                setManualBlock(false);
                handleBlockChange(value);
              }}
              disabled={(!districtCode && !manualDistrict) || blocksLoading}
            >
              <SelectTrigger>
                <SelectValue
                  placeholder={
                    blocksLoading
                      ? t('common.loading')
                      : !districtCode && !manualDistrict
                        ? "Select district first"
                        : "Select block"
                  }
                />
              </SelectTrigger>
              <SelectContent>
                {blocks.map((b) => (
                  <SelectItem key={b.code} value={b.code}>
                    {b.name}
                  </SelectItem>
                ))}
                {blockApiFailed && (
                  <SelectItem value={MANUAL_VALUE}>{t('locationCapture.enterBlockManually')}</SelectItem>
                )}
              </SelectContent>
            </Select>
            {blockApiFailed && !blocksLoading && !manualBlock && !!districtCode && (
              <LoadErrorRetry label={t('locationCapture.blocks')} onRetry={() => handleDistrictChange(districtCode)} />
            )}

            {manualBlock && (
              <Input
                value={manualBlockName}
                onChange={(e) => setManualBlockName(e.target.value)}
                placeholder={t('locationCapture.enterBlockName')}
              />
            )}
          </div>

          <div className="space-y-1.5">
            <Label>{t('village')} <span className="text-rose-600" aria-hidden="true">*</span></Label>
            <Select
              value={manualVillage ? MANUAL_VALUE : villageCode}
              onValueChange={(value) => {
                if (value === MANUAL_VALUE) {
                  setManualVillage(true);
                  setVillageCode("");
                  return;
                }

                setManualVillage(false);
                setVillageCode(value);
              }}
              disabled={(!blockCode && !manualBlock) || villagesLoading}
            >
              <SelectTrigger>
                <SelectValue
                  placeholder={
                    villagesLoading
                      ? t('common.loading')
                      : !blockCode && !manualBlock
                        ? "Select block first"
                        : "Select village"
                  }
                />
              </SelectTrigger>
              <SelectContent>
                {villages.map((v) => (
                  <SelectItem key={v.code} value={v.code}>
                    {v.name}
                  </SelectItem>
                ))}
                {villageApiFailed && (
                  <SelectItem value={MANUAL_VALUE}>{t('locationCapture.enterVillageManually')}</SelectItem>
                )}
              </SelectContent>
            </Select>

            {villageApiFailed && !villagesLoading && !manualVillage && !!blockCode && (
              <LoadErrorRetry label={t('locationCapture.villages')} onRetry={() => handleBlockChange(blockCode)} />
            )}

            {manualVillage && (
              <Input
                value={manualVillageName}
                onChange={(e) => setManualVillageName(e.target.value)}
                placeholder={t('editProfile.orgLocationVillagePlaceholder')}
              />
            )}
          </div>
        </div>
        </div>

        <DialogFooter className="flex-col gap-2 border-t border-border-subtle bg-surface px-5 py-4 pb-[max(1rem,env(safe-area-inset-bottom))] sm:flex-col sm:space-x-0 sm:px-6">
          {!canConfirm && !!coords && (
            <p className="text-center text-xs text-text-tertiary">{t('locationCapture.selectYourStateDistrict')}</p>
          )}
          <Button
            className="h-11 w-full"
            onClick={handleConfirm}
            disabled={!canConfirm}
          >{t('locationCapture.confirmSubmit')}</Button>
          <Button
            variant="ghost"
            className="w-full"
            onClick={() => onOpenChange(false)}
          >{t('common.cancel')}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// Inline message shown when a location list fails to load, with a way to try again without a page refresh.
function LoadErrorRetry({ label, onRetry }: { label: string; onRetry: () => void }) {
  const { t } = useTranslation();
  return (
    <p role="alert" className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-destructive">
      <span>{t('locationCapture.couldnLoad', { label })}</span>
      <button
        type="button"
        onClick={onRetry}
        className="inline-flex items-center gap-1 rounded-sm font-semibold underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <RotateCw className="h-3 w-3" aria-hidden="true" />
        {t('faq.retry')}
      </button>
      <span className="text-muted-foreground">{t('locationCapture.orChooseEnterManually')}</span>
    </p>
  );
}
