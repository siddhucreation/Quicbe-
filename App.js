import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  SafeAreaView,
  StatusBar,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { isSupabaseConfigured, supabase } from './config/supabase';
import { COLORS, RADII, SHADOWS } from './theme/colors';
import { getOrderBucket } from './utils/format';
import AppLayout from './components/AppLayout';
import BrandLogo from './components/BrandLogo';
import LoginScreen from './screens/LoginScreen';
import OnboardingScreen from './screens/OnboardingScreen';
import DashboardScreen from './screens/DashboardScreen';
import OrdersScreen from './screens/OrdersScreen';
import ProductsScreen from './screens/ProductsScreen';
import AccountScreen from './screens/AccountScreen';

export default function App() {
  const [authLoading, setAuthLoading] = useState(true);
  const [session, setSession] = useState(null);

  const [merchantLoading, setMerchantLoading] = useState(false);
  const [merchant, setMerchant] = useState(null);
  const [editingProfile, setEditingProfile] = useState(false);

  const [activeTab, setActiveTab] = useState('dashboard');
  const [productsSubTab, setProductsSubTab] = useState('products');
  const [openAddProductTrigger, setOpenAddProductTrigger] = useState(0);

  const [products, setProducts] = useState([]);
  const [categories, setCategories] = useState([]);
  const [orders, setOrders] = useState([]);
  const [printingRequestsByOrder, setPrintingRequestsByOrder] = useState({});
  const [printingCentre, setPrintingCentre] = useState(null);
  const [payouts, setPayouts] = useState([]);

  const [refreshing, setRefreshing] = useState(false);
  const [togglingStore, setTogglingStore] = useState(false);
  const [updatingOrderId, setUpdatingOrderId] = useState(null);
  const [realtimeConnected, setRealtimeConnected] = useState(false);
  const [globalError, setGlobalError] = useState('');

  const merchantIdRef = useRef(null);
  merchantIdRef.current = merchant?.id || null;

  // 1. Auth Session Listener
  useEffect(() => {
    if (!isSupabaseConfigured || !supabase) {
      setAuthLoading(false);
      return undefined;
    }

    let mounted = true;
    supabase.auth
      .getSession()
      .then(({ data }) => {
        if (mounted) {
          setSession(data?.session || null);
          setAuthLoading(false);
        }
      })
      .catch(() => {
        if (mounted) setAuthLoading(false);
      });

    const { data: authListener } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      setSession(nextSession || null);
      if (!nextSession) {
        setMerchant(null);
        setProducts([]);
        setCategories([]);
        setOrders([]);
        setPrintingRequestsByOrder({});
        setPrintingCentre(null);
        setPayouts([]);
        setEditingProfile(false);
        setActiveTab('dashboard');
        setGlobalError('');
      }
    });

    return () => {
      mounted = false;
      authListener?.subscription?.unsubscribe();
    };
  }, []);

  // 2. Fetch Merchant Profile by authenticated owner_user_id
  const loadMerchantProfile = useCallback(async (userId) => {
    if (!supabase || !userId) return;
    setMerchantLoading(true);
    setGlobalError('');
    try {
      const { data, error } = await supabase
        .from('merchants')
        .select('*')
        .eq('owner_user_id', userId)
        .maybeSingle();

      if (error) {
        setGlobalError(error.message || 'Unable to load merchant profile.');
        setMerchant(null);
      } else {
        setMerchant(data || null);
      }
    } catch (err) {
      setGlobalError(err?.message || 'Unexpected error fetching merchant profile.');
    } finally {
      setMerchantLoading(false);
    }
  }, []);

  useEffect(() => {
    if (session?.user?.id) {
      loadMerchantProfile(session.user.id);
    }
  }, [session?.user?.id, loadMerchantProfile]);

  // 3. Load Live Orders + Linked Order Items + Printing Requests
  const loadOrdersBundle = useCallback(async (merchantId) => {
    if (!supabase || !merchantId) return;

    let ordersData = [];
    const embeddedRes = await supabase
      .from('orders')
      .select('*, order_items(*)')
      .eq('merchant_id', merchantId)
      .order('created_at', { ascending: false });

    if (embeddedRes.error) {
      // Fallback query if foreign-key embed relationship is not exposed
      const plainRes = await supabase
        .from('orders')
        .select('*')
        .eq('merchant_id', merchantId)
        .order('created_at', { ascending: false });

      if (plainRes.error) {
        setGlobalError(plainRes.error.message || 'Could not load orders.');
        return;
      }
      ordersData = plainRes.data || [];

      if (ordersData.length > 0) {
        const orderIds = ordersData.map((o) => o.id);
        const itemsRes = await supabase
          .from('order_items')
          .select('*')
          .in('order_id', orderIds);

        if (!itemsRes.error && Array.isArray(itemsRes.data)) {
          const itemsMap = {};
          itemsRes.data.forEach((item) => {
            if (!itemsMap[item.order_id]) itemsMap[item.order_id] = [];
            itemsMap[item.order_id].push(item);
          });
          ordersData = ordersData.map((order) => ({
            ...order,
            order_items: itemsMap[order.id] || [],
          }));
        }
      }
    } else {
      ordersData = embeddedRes.data || [];
    }

    setOrders(ordersData);

    // Load linked printing_requests for printing orders
    const printOrderIds = ordersData
      .filter((o) => String(o.service_type || '').toLowerCase() === 'printing')
      .map((o) => o.id);

    if (printOrderIds.length === 0) {
      setPrintingRequestsByOrder({});
      return;
    }

    const printRes = await supabase
      .from('printing_requests')
      .select('*')
      .in('order_id', printOrderIds);

    if (!printRes.error && Array.isArray(printRes.data)) {
      const map = {};
      printRes.data.forEach((req) => {
        if (req.order_id) map[req.order_id] = req;
      });
      setPrintingRequestsByOrder(map);
    }
  }, []);

  // 4. Load All Merchant Workspace Data
  const loadWorkspaceData = useCallback(
    async (merchantId, showSpinner = false) => {
      if (!supabase || !merchantId) return;
      if (showSpinner) setRefreshing(true);
      try {
        const [productsRes, categoriesRes, printingRes, payoutsRes] =
          await Promise.all([
            supabase
              .from('products')
              .select('*')
              .eq('merchant_id', merchantId)
              .order('created_at', { ascending: false }),
            supabase.from('categories').select('*').order('name', { ascending: true }),
            supabase
              .from('printing_centres')
              .select('*')
              .eq('merchant_id', merchantId)
              .maybeSingle(),
            supabase
              .from('merchant_payouts')
              .select('*')
              .eq('merchant_id', merchantId)
              .order('created_at', { ascending: false }),
          ]);

        if (!productsRes.error) {
          setProducts(productsRes.data || []);
        } else {
          // Retry without created_at order if schema lacks it
          const retryProd = await supabase
            .from('products')
            .select('*')
            .eq('merchant_id', merchantId);
          if (!retryProd.error) setProducts(retryProd.data || []);
        }

        if (!categoriesRes.error) {
          setCategories(categoriesRes.data || []);
        } else {
          const retryCat = await supabase.from('categories').select('*');
          if (!retryCat.error) setCategories(retryCat.data || []);
        }

        if (!printingRes.error) {
          setPrintingCentre(printingRes.data || null);
        } else {
          setPrintingCentre(null);
        }

        if (!payoutsRes.error) {
          setPayouts(payoutsRes.data || []);
        } else {
          const retryPay = await supabase
            .from('merchant_payouts')
            .select('*')
            .eq('merchant_id', merchantId);
          if (!retryPay.error) setPayouts(retryPay.data || []);
        }

        await loadOrdersBundle(merchantId);
      } catch (err) {
        setGlobalError(err?.message || 'Error refreshing merchant workspace.');
      } finally {
        if (showSpinner) setRefreshing(false);
      }
    },
    [loadOrdersBundle]
  );

  useEffect(() => {
    if (merchant?.id) {
      loadWorkspaceData(merchant.id, false);
    }
  }, [merchant?.id, loadWorkspaceData]);

  // 5. Supabase Realtime Subscription on public.orders filtered by merchant_id
  useEffect(() => {
    if (!supabase || !merchant?.id) {
      setRealtimeConnected(false);
      return undefined;
    }

    const channel = supabase
      .channel(`merchant-orders-${merchant.id}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'orders',
          filter: `merchant_id=eq.${merchant.id}`,
        },
        () => {
          if (merchantIdRef.current) {
            loadOrdersBundle(merchantIdRef.current);
          }
        }
      )
      .subscribe((status) => {
        setRealtimeConnected(status === 'SUBSCRIBED');
      });

    return () => {
      setRealtimeConnected(false);
      supabase.removeChannel(channel);
    };
  }, [merchant?.id, loadOrdersBundle]);

  // Refresh Handler
  const handleRefresh = useCallback(async () => {
    if (!session?.user?.id || !merchant?.id) return;
    setRefreshing(true);
    setGlobalError('');
    try {
      const { data } = await supabase
        .from('merchants')
        .select('*')
        .eq('id', merchant.id)
        .eq('owner_user_id', session.user.id)
        .maybeSingle();
      if (data) setMerchant(data);
      await loadWorkspaceData(merchant.id, false);
    } finally {
      setRefreshing(false);
    }
  }, [session?.user?.id, merchant?.id, loadWorkspaceData]);

  // Merchant Actions
  const handleToggleAcceptingOrders = async (nextValue) => {
    if (!supabase || !merchant?.id || !session?.user?.id) return;
    const prevValue = merchant.accepting_orders;
    setTogglingStore(true);
    setGlobalError('');
    setMerchant((prev) => (prev ? { ...prev, accepting_orders: nextValue } : prev));

    try {
      const { data, error } = await supabase
        .from('merchants')
        .update({ accepting_orders: nextValue })
        .eq('id', merchant.id)
        .eq('owner_user_id', session.user.id)
        .select()
        .single();

      if (error) {
        setMerchant((prev) => (prev ? { ...prev, accepting_orders: prevValue } : prev));
        setGlobalError(error.message || 'Unable to update store online status.');
      } else if (data) {
        setMerchant(data);
      }
    } catch (err) {
      setMerchant((prev) => (prev ? { ...prev, accepting_orders: prevValue } : prev));
      setGlobalError(err?.message || 'Could not update store status.');
    } finally {
      setTogglingStore(false);
    }
  };

  const handleUpdateMerchant = async (patch) => {
    if (!supabase || !merchant?.id || !session?.user?.id) {
      return { error: 'Not authenticated.' };
    }
    const { data, error } = await supabase
      .from('merchants')
      .update(patch)
      .eq('id', merchant.id)
      .eq('owner_user_id', session.user.id)
      .select()
      .single();

    if (error) return { error: error.message || 'Could not update merchant details.' };
    if (data) setMerchant(data);
    return { data };
  };

  // Order Actions
  const handleUpdateOrderStatus = async (orderId, nextStatus, extra = {}) => {
    if (!supabase || !merchant?.id) return { error: 'Store not loaded.' };
    setUpdatingOrderId(orderId);
    try {
      const payload = { order_status: nextStatus, ...extra };
      const { error } = await supabase
        .from('orders')
        .update(payload)
        .eq('id', orderId)
        .eq('merchant_id', merchant.id);

      if (error) return { error: error.message || 'Failed to update order status.' };
      await loadOrdersBundle(merchant.id);
      return { success: true };
    } catch (err) {
      return { error: err?.message || 'Unexpected error updating order.' };
    } finally {
      setUpdatingOrderId(null);
    }
  };

  const handleDashboardAcceptOrder = async (order) => {
    const res = await handleUpdateOrderStatus(order.id, 'accepted', {
      accepted_at: new Date().toISOString(),
    });
    if (res?.error) setGlobalError(res.error);
  };

  // Product Actions
  const handleSaveProduct = async (payload, productId) => {
    if (!supabase || !merchant?.id) return { error: 'Store not loaded.' };
    try {
      let res;
      if (productId) {
        res = await supabase
          .from('products')
          .update(payload)
          .eq('id', productId)
          .eq('merchant_id', merchant.id)
          .select()
          .single();
      } else {
        res = await supabase
          .from('products')
          .insert({ ...payload, merchant_id: merchant.id })
          .select()
          .single();
      }

      if (res.error) return { error: res.error.message || 'Failed to save product.' };

      setProducts((prev) => {
        if (productId) {
          return prev.map((item) => (item.id === productId ? res.data : item));
        }
        return [res.data, ...prev];
      });
      return { data: res.data };
    } catch (err) {
      return { error: err?.message || 'Unexpected error saving product.' };
    }
  };

  const handleToggleAvailability = async (productId, isAvailable) => {
    if (!supabase || !merchant?.id) return { error: 'Store not loaded.' };
    const { data, error } = await supabase
      .from('products')
      .update({ is_available: isAvailable })
      .eq('id', productId)
      .eq('merchant_id', merchant.id)
      .select()
      .single();

    if (error) return { error: error.message || 'Could not update availability.' };
    setProducts((prev) => prev.map((item) => (item.id === productId ? data : item)));
    return { data };
  };

  const handleAdjustStock = async (productId, nextStock) => {
    if (!supabase || !merchant?.id) return { error: 'Store not loaded.' };
    const { data, error } = await supabase
      .from('products')
      .update({ stock: nextStock })
      .eq('id', productId)
      .eq('merchant_id', merchant.id)
      .select()
      .single();

    if (error) return { error: error.message || 'Could not update stock.' };
    setProducts((prev) => prev.map((item) => (item.id === productId ? data : item)));
    return { data };
  };

  const handleDeleteProduct = async (productId) => {
    if (!supabase || !merchant?.id) return { error: 'Store not loaded.' };
    const { error } = await supabase
      .from('products')
      .delete()
      .eq('id', productId)
      .eq('merchant_id', merchant.id);

    if (error) return { error: error.message || 'Could not delete product.' };
    setProducts((prev) => prev.filter((item) => item.id !== productId));
    return { success: true };
  };

  // Printing Rates Action
  const handleSavePrintRates = async (fields) => {
    if (!supabase || !merchant?.id || !printingCentre?.id) {
      return { error: 'No printing centre record found.' };
    }
    const { data, error } = await supabase
      .from('printing_centres')
      .update(fields)
      .eq('id', printingCentre.id)
      .eq('merchant_id', merchant.id)
      .select()
      .single();

    if (error) return { error: error.message || 'Could not update print rates.' };
    setPrintingCentre(data);
    return { data };
  };

  // Sign Out
  const handleSignOut = async () => {
    if (supabase) {
      await supabase.auth.signOut();
    }
  };

  const newOrdersCount = orders.filter(
    (order) => getOrderBucket(order.order_status) === 'new'
  ).length;

  // Missing Supabase Env Vars Screen
  if (!isSupabaseConfigured) {
    return (
      <SafeAreaView style={styles.setupRoot}>
        <StatusBar barStyle="light-content" backgroundColor={COLORS.primary} />
        <View style={[styles.setupCard, SHADOWS.elevated]}>
          <BrandLogo size={54} showWordmark dark={false} subtitle="MERCHANT" />
          <View style={styles.setupDivider} />
          <View style={styles.setupAlertRow}>
            <Ionicons name="key-outline" size={20} color={COLORS.warning} />
            <Text style={styles.setupTitle}>Supabase environment required</Text>
          </View>
          <Text style={styles.setupBody}>
            Configure your public Supabase project credentials before launching the QuicBe Merchant app:
          </Text>
          <View style={styles.codeBox}>
            <Text style={styles.codeLine}>EXPO_PUBLIC_SUPABASE_URL</Text>
            <Text style={styles.codeLine}>EXPO_PUBLIC_SUPABASE_ANON_KEY</Text>
          </View>
          <Text style={styles.setupHint}>
            Add them in a local .env file or your Expo / EAS environment settings and restart the app. Never place a service_role key in client code.
          </Text>
        </View>
      </SafeAreaView>
    );
  }

  // Loading Splash
  if (authLoading || (session && merchantLoading && !merchant)) {
    return (
      <SafeAreaView style={styles.splashRoot}>
        <StatusBar barStyle="light-content" backgroundColor={COLORS.primary} />
        <BrandLogo size={68} showWordmark dark subtitle="MERCHANT" />
        <ActivityIndicator size="large" color={COLORS.accent} style={styles.splashSpinner} />
        <Text style={styles.splashText}>
          {authLoading ? 'Starting QuicBe Merchant...' : 'Loading your store profile...'}
        </Text>
      </SafeAreaView>
    );
  }

  // Auth Flow
  if (!session) {
    return (
      <>
        <StatusBar barStyle="light-content" backgroundColor={COLORS.primary} />
        <LoginScreen />
      </>
    );
  }

  // Onboarding / Edit Full Profile Flow
  if (!merchant || editingProfile) {
    return (
      <>
        <StatusBar barStyle="light-content" backgroundColor={COLORS.primary} />
        <OnboardingScreen
          session={session}
          existingMerchant={editingProfile ? merchant : null}
          onCompleted={(savedMerchant) => {
            setMerchant(savedMerchant);
            setEditingProfile(false);
          }}
          onCancel={editingProfile ? () => setEditingProfile(false) : undefined}
          onSignOut={handleSignOut}
        />
      </>
    );
  }

  // Main Responsive Merchant Workspace
  return (
    <>
      <StatusBar barStyle="light-content" backgroundColor={COLORS.primary} />
      <AppLayout
        activeTab={activeTab}
        onTabChange={(tab) => setActiveTab(tab)}
        merchant={merchant}
        newOrdersCount={newOrdersCount}
        togglingStore={togglingStore}
        onToggleAcceptingOrders={handleToggleAcceptingOrders}
        onSignOut={handleSignOut}
      >
        {activeTab === 'dashboard' ? (
          <DashboardScreen
            merchant={merchant}
            printingCentre={printingCentre}
            orders={orders}
            products={products}
            refreshing={refreshing}
            togglingStore={togglingStore}
            error={globalError}
            onDismissError={() => setGlobalError('')}
            onRefresh={handleRefresh}
            onToggleAcceptingOrders={handleToggleAcceptingOrders}
            onEditDetails={() => setEditingProfile(true)}
            onOpenAddProduct={() => {
              setProductsSubTab('products');
              setOpenAddProductTrigger((n) => n + 1);
              setActiveTab('products');
            }}
            onNavigateOrders={() => setActiveTab('orders')}
            onNavigatePrintRates={() => {
              setProductsSubTab('print_rates');
              setActiveTab('products');
            }}
            onAcceptOrder={handleDashboardAcceptOrder}
            acceptingOrderId={updatingOrderId}
          />
        ) : null}

        {activeTab === 'orders' ? (
          <OrdersScreen
            orders={orders}
            printingRequestsByOrder={printingRequestsByOrder}
            realtimeConnected={realtimeConnected}
            refreshing={refreshing}
            onRefresh={handleRefresh}
            onUpdateOrderStatus={handleUpdateOrderStatus}
            updatingOrderId={updatingOrderId}
          />
        ) : null}

        {activeTab === 'products' ? (
          <ProductsScreen
            merchant={merchant}
            printingCentre={printingCentre}
            products={products}
            categories={categories}
            requestedSubTab={productsSubTab}
            onSubTabConsumed={() => setProductsSubTab('products')}
            openAddTrigger={openAddProductTrigger}
            onAddTriggerConsumed={() => setOpenAddProductTrigger(0)}
            refreshing={refreshing}
            onRefresh={handleRefresh}
            onSaveProduct={handleSaveProduct}
            onToggleAvailability={handleToggleAvailability}
            onAdjustStock={handleAdjustStock}
            onDeleteProduct={handleDeleteProduct}
            onSavePrintRates={handleSavePrintRates}
          />
        ) : null}

        {activeTab === 'account' ? (
          <AccountScreen
            session={session}
            merchant={merchant}
            payouts={payouts}
            refreshing={refreshing}
            onRefresh={handleRefresh}
            onUpdateMerchant={handleUpdateMerchant}
            onEditFullProfile={() => setEditingProfile(true)}
            onSignOut={handleSignOut}
          />
        ) : null}
      </AppLayout>
    </>
  );
}

const styles = StyleSheet.create({
  splashRoot: {
    flex: 1,
    backgroundColor: COLORS.primary,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  splashSpinner: {
    marginTop: 28,
  },
  splashText: {
    marginTop: 12,
    fontSize: 13,
    fontWeight: '600',
    color: COLORS.whiteAlpha70,
  },
  setupRoot: {
    flex: 1,
    backgroundColor: COLORS.primary,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 20,
  },
  setupCard: {
    width: '100%',
    maxWidth: 460,
    backgroundColor: COLORS.card,
    borderRadius: RADII.xl,
    padding: 24,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  setupDivider: {
    height: 1,
    backgroundColor: COLORS.border,
    marginVertical: 18,
  },
  setupAlertRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 8,
  },
  setupTitle: {
    fontSize: 17,
    fontWeight: '800',
    color: COLORS.text,
  },
  setupBody: {
    fontSize: 13,
    color: COLORS.textSecondary,
    lineHeight: 19,
    marginBottom: 12,
  },
  codeBox: {
    backgroundColor: COLORS.surface,
    borderRadius: RADII.md,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    padding: 12,
    gap: 6,
    marginBottom: 12,
  },
  codeLine: {
    fontSize: 13,
    fontWeight: '700',
    color: COLORS.primary,
  },
  setupHint: {
    fontSize: 12,
    color: COLORS.textMuted,
    lineHeight: 18,
  },
});
