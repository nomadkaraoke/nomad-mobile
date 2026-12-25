import { getCreditCatalog, getMe, type CreditCatalog, type CreditPackage, type WebLink } from '@nomad/api-gen';
import { formatPrice } from '@nomad/core';
import { isolate, useTranslations } from '@nomad/i18n';
import { Button, colors, Screen, Tappable, Text } from '@nomad/ui';
import { useQuery } from '@tanstack/react-query';
import { router, Stack, useLocalSearchParams, type Href } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Ionicons } from '@expo/vector-icons';
import { Platform, View } from 'react-native';

import { isInAppPath, openSignIn } from '../auth/signInUi';
import { useAuth } from '../auth/store';
import { creditsNeeded, DEFAULT_COST, displayCredits } from '../credits/balance';
import { NegativeBalanceNote } from '../credits/NegativeBalanceNote';
import { formatEach, packValues } from '../credits/packValues';
import { createPurchaseLock } from '../credits/purchaseLock';
import { getPurchases, type PurchasesAdapter, type StoreProduct } from '../credits/purchases';
import { useCheckout, type CheckoutPhase } from '../credits/useCheckout';
import { useStorePurchase, type StorePurchasePhase } from '../credits/useStorePurchase';
import { currentLocale } from '../locale';
import { isFreshIntent, useMakeIntent } from '../make/intentStore';
import { FooterScreen } from '../ui/FooterScreen';
import { Loading } from '../ui/Loading';

const DEFAULT_PACKAGE = '3_credits';
const POPULAR = '3_credits';
const DEFAULT_WEB_LINK_COPY = 'credits.webLink.default';

type Phase = CheckoutPhase | StorePurchasePhase;

type CatalogQuery = { data?: CreditCatalog; isPending: boolean; isError: boolean; refetch: () => unknown };

/**
 * Spec §4.5 / Phase 6: pick a package and pay, then land back where the person came from. With in-app purchases on
 * (a RevenueCat key, or the local stack's fake) the store sells the packs, plus a web link where gen's `web_link`
 * allows it for the store country; with them off, today's web checkout.
 */
export default function CreditsScreen() {
  const t = useTranslations('credits');
  const ta = useTranslations('account');
  const { returnTo } = useLocalSearchParams<{ returnTo?: string }>();
  const auth = useAuth((s) => s.state);
  const email = auth.status === 'signedIn' ? auth.session.email : null;

  // Signed out: the sign-in sheet returns here.
  // Keep the original returnTo through sign-in so the purchase still ends back in the make flow.
  const signInReturn = returnTo && isInAppPath(returnTo) ? `/credits?returnTo=${encodeURIComponent(returnTo)}` : '/credits';
  const askedSignIn = useRef(false);
  useEffect(() => {
    if (auth.status === 'signedOut' && !askedSignIn.current) {
      askedSignIn.current = true;
      openSignIn(signInReturn);
    }
  }, [auth.status, signInReturn]);

  const catalog = useQuery({ queryKey: ['credit-packages'], queryFn: getCreditCatalog, enabled: Boolean(email) });

  if (!email) {
    return (
      <Screen testID="credits-screen" underHeader>
        <Stack.Screen options={{ title: t('title') }} />
        <Text variant="muted">{t('signInPrompt')}</Text>
        <Button testID="credits-signin" label={ta('signIn')} onPress={() => openSignIn(signInReturn)} />
      </Screen>
    );
  }
  // Ruling R36: a gen that predates store product ids (no package has one) keeps the web checkout.
  const storeSells = !catalog.data || catalog.data.packages.some((p) => p.storeProductId);
  const adapter = storeSells ? getPurchases() : null;
  return adapter ? (
    <StoreCreditsBody adapter={adapter} email={email} returnTo={returnTo} catalog={catalog} />
  ) : (
    <WebCreditsBody email={email} returnTo={returnTo} catalog={catalog} />
  );
}

type BodyProps = { email: string; returnTo: string | undefined; catalog: CatalogQuery };

/** Paid and credited: back to where the person came from (the make flow still holds the song). */
function useLeaveWhenAdded(phase: string, returnTo: string | undefined) {
  const left = useRef(false);
  useEffect(() => {
    if (phase !== 'added' || left.current) return;
    left.current = true;
    const timer = setTimeout(() => {
      // Back when there is history (replacing would stack a second (tabs) under the root); a cold-start
      // credits screen has none, so it is replaced with returnTo, or Me where the balance shows.
      const target = returnTo && isInAppPath(returnTo) ? (returnTo as Href) : '/me';
      if (router.canGoBack()) router.back();
      else router.replace(target);
    }, 1500); // long enough to read "Credits added" before the make flow comes back
    return () => clearTimeout(timer);
  }, [phase, returnTo]);
}

/** Today's web checkout (IAP off): Stripe in an in-app browser. */
function WebCreditsBody({ email, returnTo, catalog }: BodyProps) {
  const t = useTranslations('credits');
  const locale = currentLocale();
  const checkout = useCheckout(email);
  const { phase } = checkout;
  const [selected, setSelected] = useState(DEFAULT_PACKAGE);
  useLeaveWhenAdded(phase, returnTo);

  const packages = catalog.data?.packages;
  const chosen = packages?.find((p) => p.id === selected) ?? packages?.[0];
  const locked = phase === 'pending';

  return (
    <FooterScreen
      testID="credits-screen"
      footer={
        <Button
          testID="credits-checkout"
          label={t('checkout')}
          loading={checkout.busy}
          disabled={!chosen || phase === 'added' || locked}
          onPress={() => chosen && void checkout.start(chosen.id)}
        />
      }
    >
      <Header email={email} returnTo={returnTo} />
      <PhaseBanners phase={phase} failedText={t('checkoutFailed')} onRefresh={() => void checkout.refresh()} />
      <PackageList
        catalog={catalog}
        items={packages?.map((p) => ({
          pkg: p,
          price: formatPrice(p.priceCents, 'USD', locale),
          amount: p.priceCents / 100,
          currency: 'USD',
        }))}
        chosenId={chosen?.id}
        onSelect={setSelected}
        disabled={locked}
      />
    </FooterScreen>
  );
}

/** Whether gen's `web_link` rollout lists this store country for this platform. */
const webLinkAllowed = (link: WebLink | undefined, country: string | null | undefined) => {
  if (!link || !country) return false;
  const list = Platform.OS === 'ios' ? link.showFor.ios : Platform.OS === 'android' ? link.showFor.android : [];
  return list.some((c) => c.toUpperCase() === country.toUpperCase());
};

// Once per launch: Sentry keeps console warnings as breadcrumbs, so a crash report shows the store had no packs.
let warnedNoStoreProducts = false;

/**
 * In-app purchases on: store prices and the store sheet; the web checkout only where `web_link` allows it.
 * Ruling R43: a store that knows none of gen's product ids (not created in the console yet) sells nothing, so the
 * screen falls back to today's web checkout instead of a dead "couldn't load" with Retry.
 */
function StoreCreditsBody({ adapter, email, returnTo, catalog }: BodyProps & { adapter: PurchasesAdapter }) {
  const t = useTranslations('credits');
  const tAll = useTranslations();
  // One guard for both channels: Buy and the web link can't start two payments at once.
  const [lock] = useState(createPurchaseLock);
  const store = useStorePurchase(adapter, email, lock);
  const checkout = useCheckout(email, lock);
  const [channel, setChannel] = useState<'iap' | 'web'>('iap');
  const [selected, setSelected] = useState(DEFAULT_PACKAGE);
  const phase: Phase = channel === 'web' ? checkout.phase : store.phase;
  useLeaveWhenAdded(phase, returnTo);

  const storeIds = (catalog.data?.packages ?? []).flatMap((p) => (p.storeProductId ? [p.storeProductId] : []));
  const products = useQuery({
    queryKey: ['credit-store-products', storeIds],
    queryFn: () => adapter.products(storeIds),
    enabled: storeIds.length > 0,
  });
  // The store country decides the web link; an unknown country (or a failed lookup) shows none.
  const country = useQuery({ queryKey: ['store-country'], queryFn: () => adapter.storefrontCountry(), staleTime: Infinity });
  const me = useQuery({ queryKey: ['me', email], queryFn: getMe });

  // Only packs the store actually sells (gen maps them, the store knows the product).
  const byId = new Map<string, StoreProduct>((products.data ?? []).map((p) => [p.id, p]));
  const items = (catalog.data?.packages ?? []).flatMap((pkg) => {
    const product = pkg.storeProductId ? byId.get(pkg.storeProductId) : undefined;
    return product && pkg.storeProductId ? [{ pkg, storeProductId: pkg.storeProductId, product }] : [];
  });
  const chosen = items.find((i) => i.pkg.id === selected) ?? items[0];
  const webLink = catalog.data?.webLink;
  const showWebLink = webLinkAllowed(webLink, country.data);
  const copyKey = webLink && tAll.has(webLink.copyKey) ? webLink.copyKey : DEFAULT_WEB_LINK_COPY;
  const discount = me.data?.referralDiscountPercent;

  const storeSellsNone = !catalog.isPending && !catalog.isError && products.isSuccess && items.length === 0;
  useEffect(() => {
    if (!storeSellsNone || warnedNoStoreProducts) return;
    warnedNoStoreProducts = true;
    console.warn(`[credits] the store returned none of ${storeIds.length} product ids; using the web checkout`);
  }, [storeSellsNone, storeIds.length]);

  const busy = store.busy || checkout.busy;
  const locked = phase === 'pending' || phase === 'added';
  // A disabled query (no store ids: an older gen) also reads as pending, so only count it when it runs.
  const productsPending = storeIds.length > 0 && products.isPending;
  const listQuery: CatalogQuery = {
    data: catalog.data,
    isPending: catalog.isPending || productsPending,
    isError: catalog.isError || products.isError,
    refetch: () => {
      void catalog.refetch();
      void products.refetch();
    },
  };

  if (storeSellsNone) return <WebCreditsBody email={email} returnTo={returnTo} catalog={catalog} />;

  return (
    <FooterScreen
      testID="credits-screen"
      footer={
        <>
          <Button
            testID="credits-buy"
            label={chosen ? t('buyFor', { price: chosen.product.priceString }) : t('buy')}
            loading={store.busy}
            disabled={!chosen || locked || checkout.busy}
            onPress={() => {
              if (!chosen) return;
              setChannel('iap');
              void store.start({ id: chosen.pkg.id, storeProductId: chosen.storeProductId });
            }}
          />
          {showWebLink ? (
            <Button
              testID="credits-web-link"
              variant="secondary"
              label={tAll(copyKey)}
              loading={checkout.busy}
              disabled={!chosen || locked || store.busy}
              onPress={() => {
                if (!chosen) return;
                setChannel('web');
                void checkout.start(chosen.pkg.id);
              }}
            />
          ) : null}
        </>
      }
    >
      <Header email={email} returnTo={returnTo} />
      {/* App Review 3.1.1: the note points at web buying, so only where the web link is offered. */}
      {discount && showWebLink ? (
        <Text variant="muted" testID="credits-referral-note">
          {t('referralNote', { percent: discount })}
        </Text>
      ) : null}
      <PhaseBanners
        phase={phase}
        failedText={channel === 'web' ? t('checkoutFailed') : t('purchaseFailed')}
        onRefresh={() => void (channel === 'web' ? checkout.refresh() : store.refresh())}
      />
      <PackageList
        catalog={listQuery}
        items={items.map(({ pkg, product }) => ({
          pkg,
          price: product.priceString,
          amount: product.price,
          currency: product.currency,
        }))}
        chosenId={chosen?.pkg.id}
        onSelect={setSelected}
        disabled={locked || busy}
      />
    </FooterScreen>
  );
}

/**
 * Title, explainer, the balance (never clamped: a refund can take it below 0) and why the person is here: what
 * the video they were making needs, or how many credits clear a balance below zero.
 */
function Header({ email, returnTo }: { email: string; returnTo: string | undefined }) {
  const t = useTranslations('credits');
  const me = useQuery({ queryKey: ['me', email], queryFn: getMe });
  // A caller can name the song and the cost (Try again on a failed job); the make flow's song is on the phone.
  const params = useLocalSearchParams<{ title?: string; need?: string }>();
  const intent = useMakeIntent((s) => s.intent);
  const title = params.title || (returnTo === '/make/new' && isFreshIntent(intent) ? intent.title : null);
  const asked = Number(params.need);
  const cost = Number.isFinite(asked) && asked >= 1 ? Math.floor(asked) : DEFAULT_COST;
  const balance = me.data?.credits;
  const fromMake = Boolean(title) || params.need !== undefined;
  const needed = balance === undefined ? cost : creditsNeeded(balance, cost);
  return (
    <>
      {/* "Buy credits" is the native header's title. */}
      <Stack.Screen options={{ title: t('title') }} />
      {balance !== undefined && balance < 0 ? (
        <NegativeBalanceNote testID="credits-negative-balance" balance={balance} cost={cost} />
      ) : fromMake && needed > 0 ? (
        <Text testID="credits-reason" variant="subtitle">
          {title ? t('needForSong', { needed, title: isolate(title) }) : t('needGeneric', { needed })}
        </Text>
      ) : null}
      <Text variant="muted">{t('explainer')}</Text>
      {balance !== undefined ? <Text testID="credits-balance">{t('balance', { credits: displayCredits(balance) })}</Text> : null}
    </>
  );
}

function PhaseBanners({ phase, failedText, onRefresh }: { phase: Phase; failedText: string; onRefresh: () => void }) {
  const t = useTranslations('credits');
  return (
    <>
      {phase === 'added' ? (
        <View testID="credits-added" className="flex-row items-center gap-2 rounded-lg border border-success/40 bg-success/10 p-3">
          <Ionicons name="checkmark-circle" size={22} color={colors.success} accessibilityElementsHidden importantForAccessibility="no" />
          <Text className="font-semibold text-success">{t('added')}</Text>
        </View>
      ) : null}
      {phase === 'noPayment' ? (
        <View testID="credits-no-payment" className="rounded-lg border border-border bg-card p-3">
          <Text variant="muted">{t('noPayment')}</Text>
        </View>
      ) : null}
      {phase === 'pending' ? (
        <View testID="credits-pending" className="gap-2 rounded-lg border border-border bg-card p-3">
          <Text>{t('pending')}</Text>
          <Button testID="credits-refresh" variant="secondary" label={t('refresh')} onPress={onRefresh} />
        </View>
      ) : null}
      {phase === 'awaitingApproval' ? (
        <View testID="credits-awaiting-approval" className="rounded-lg border border-border bg-card p-3">
          <Text variant="muted">{t('store.awaitingApproval')}</Text>
        </View>
      ) : null}
      {phase === 'failed' ? <Text variant="error" testID="credits-failed">{failedText}</Text> : null}
    </>
  );
}

type PackageItem = { pkg: CreditPackage; price: string; amount: number; currency: string };

function PackageList({
  catalog,
  items,
  chosenId,
  onSelect,
  disabled,
}: {
  catalog: CatalogQuery;
  items: PackageItem[] | undefined;
  chosenId: string | undefined;
  onSelect: (id: string) => void;
  disabled: boolean;
}) {
  const t = useTranslations('credits');
  const tc = useTranslations('common');
  if (catalog.isPending) return <Loading testID="credits-loading" />;
  if (catalog.isError || !items) {
    return (
      <View className="items-start gap-2">
        <Text variant="error">{t('loadFailed')}</Text>
        <Button testID="credits-retry" variant="secondary" label={tc('retry')} onPress={() => void catalog.refetch()} />
      </View>
    );
  }
  const locale = currentLocale();
  const values = packValues(items.map((i) => ({ id: i.pkg.id, credits: i.pkg.credits, amount: i.amount })));
  return (
    <>
      {items.map(({ pkg: p, price, currency }) => {
        const on = p.id === chosenId;
        const value = values.get(p.id);
        const each = value ? formatEach(value.each, currency, locale) : null;
        return (
          <Tappable
            key={p.id}
            testID={`credits-pkg-${p.id}`}
            accessibilityRole="radio"
            accessibilityState={{ selected: on, disabled }}
            disabled={disabled}
            onPress={() => onSelect(p.id)}
            className={`flex-row items-center justify-between gap-3 rounded-lg border p-4 ${on ? 'border-primary bg-card' : 'border-border'}`}
          >
            <View className="shrink gap-0.5">
              <View className="flex-row flex-wrap items-center gap-2">
                <Text variant="bodyStrong">{t('packageCredits', { credits: p.credits })}</Text>
                {/* The one tag. Neutral: pink marks the selected pack and the Buy button. */}
                {p.id === POPULAR ? (
                  <Text
                    testID={`credits-badge-${p.id}`}
                    className="overflow-hidden rounded-full bg-surface-raised px-2 py-0.5 text-xs font-bold text-text"
                  >
                    {t('popular')}
                  </Text>
                ) : null}
              </View>
              {/* The same two facts on every pack: what a credit costs here, and the saving against the single pack. */}
              {each ? (
                <Text testID={`credits-each-${p.id}`} variant="muted">
                  {value?.savePercent ? t('eachSave', { price: each, percent: value.savePercent }) : t('each', { price: each })}
                </Text>
              ) : null}
            </View>
            <Text className="font-bold">{price}</Text>
          </Tappable>
        );
      })}
    </>
  );
}
