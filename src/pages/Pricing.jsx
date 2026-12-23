import { useUiLanguage } from '../utils/uiTranslation';
import React, { useState } from 'react';
import { Link, useOutletContext } from 'react-router-dom';
import { useTranslation, Trans } from 'react-i18next';
import { Check, Star, Zap, Crown, Globe, Shield, Rocket, ArrowRight, MessageCircle, Smartphone } from 'lucide-react';
import { useFinance } from '../hooks/useFinance';
import { PLAN_PRICES } from '../config/features';
import { getSupportWhatsAppUrl } from '../utils/support';
import { startCheckout } from '../services/payments.service';

const DAYS_PER_MONTH = 30;

export default function Pricing() {
  useUiLanguage();
  const { t, i18n } = useTranslation();
  const { state } = useFinance();
  const { showToast } = useOutletContext?.() || { showToast: console.log };
  const [billingCycle, setBillingCycle] = useState('monthly'); // 'monthly' or 'annual'
  const [checkoutPlan, setCheckoutPlan] = useState(null);

  if (state.user?.role === 'admin') {
    return (
      <section aria-labelledby="admin-access-title" className="glass-card grid justify-items-start gap-4 p-6">
        <h1 id="admin-access-title" className="font-display text-2xl font-bold text-[var(--color-text)]">
          {t('settings.reliable.tiers.admin')}
        </h1>
        <p className="text-sm text-[var(--color-muted)]">{t('pricing.admin_description')}</p>
        <Link to="/" className="btn btn-secondary">{t('layout.home')}</Link>
      </section>
    );
  }

  const currentTier = state.settings?.subscription_tier || 'free';
  // Um plano pago com data de fim pode ser renovado antes de acabar: o servidor soma o novo período ao prazo atual.
  const expiresAt = state.settings?.subscription_expires_at || '';
  const expiresLabel = expiresAt && !Number.isNaN(new Date(expiresAt).getTime())
    ? new Date(expiresAt).toLocaleDateString(i18n.language === 'en' ? 'en-GB' : 'pt-MZ')
    : '';
  const canRenew = (plan) => plan.premium && plan.id === currentTier && Boolean(expiresLabel);
  const supportUrl = getSupportWhatsAppUrl();

  const plans = [
    {
      id: 'free',
      name: t('pricing.plans.starter.name'),
      price: 0,
      desc: t('pricing.plans.starter.desc'),
      icon: Rocket,
      color: 'var(--color-ocean)',
      features: t('pricing.plans.starter.features', { returnObjects: true }),
      buttonText: t('pricing.plans.starter.btn'),
      premium: false
    },
    {
      id: 'growth',
      name: t('pricing.plans.growth.name'),
      price: PLAN_PRICES.growth[billingCycle],
      desc: t('pricing.plans.growth.desc'),
      icon: Zap,
      color: 'var(--color-gold)',
      popular: true,
      popularBadge: t('pricing.plans.growth.badge'),
      features: t('pricing.plans.growth.features', { returnObjects: true }),
      buttonText: t('pricing.plans.growth.btn'),
      premium: true
    },
    {
      id: 'pro',
      name: t('pricing.plans.pro.name'),
      price: PLAN_PRICES.pro[billingCycle],
      desc: t('pricing.plans.pro.desc'),
      icon: Crown,
      color: 'var(--color-midnight)',
      dark: true,
      features: t('pricing.plans.pro.features', { returnObjects: true }),
      buttonText: t('pricing.plans.pro.btn'),
      premium: true
    }
  ];

  // Paga com M-Pesa, e-Mola ou cartão pela PaySuite. Se o pagamento não estiver configurado,
  // cai para o WhatsApp com a mensagem já escrita, para ninguém ficar sem forma de pagar.
  const handleChoosePlan = async (plan) => {
    if (!plan.premium || checkoutPlan || (plan.id === currentTier && !canRenew(plan))) return;
    setCheckoutPlan(plan.id);
    try {
      await startCheckout(plan.id, billingCycle);
    } catch {
      setCheckoutPlan(null);
      const url = getSupportWhatsAppUrl(t('pricing.payment.message', {
        plan: plan.name,
        cycle: t(`pricing.billing.${billingCycle}`),
        email: state.user?.email || ''
      }));
      if (url) {
        showToast(t('pricing.payment.fallback'));
        window.open(url, '_blank', 'noopener,noreferrer');
      } else {
        showToast(t('pricing.payment.unavailable'));
      }
    }
  };

  return (
    <div className="animate-fade-in" style={{ paddingBottom: '4rem' }}>
      {/* Header */}
      <div style={{ textAlign: 'center', marginBottom: '3rem' }}>
        <div style={{ 
          display: 'inline-flex', 
          alignItems: 'center', 
          gap: '0.5rem', 
          padding: '0.5rem 1rem', 
          background: 'rgba(201, 150, 58, 0.14)', 
          color: 'var(--color-gold-text)',
          borderRadius: '999px',
          fontSize: '0.75rem',
          fontWeight: 700,
          textTransform: 'uppercase',
          letterSpacing: '1px',
          marginBottom: '1rem'
        }}>
          <Star size={14} /> {t('pricing.tag')}
        </div>
        <h1 style={{ 
          fontFamily: 'var(--font-display)', 
          fontSize: '2.5rem', 
          fontWeight: 700, 
          color: 'var(--color-text)',
          marginBottom: '1rem'
        }}>
          <Trans i18nKey="pricing.title" components={{ span: <span style={{ color: 'var(--color-gold-text)' }} /> }} />
        </h1>
        <p style={{ color: 'var(--color-muted)', maxWidth: '600px', margin: '0 auto 2rem' }}>
          {t('pricing.description')}
        </p>

        {/* Toggle billing */}
        <div style={{ 
          display: 'inline-flex', 
          background: 'var(--color-cream)', 
          padding: '0.5rem', 
          borderRadius: '16px',
          border: '1px solid var(--color-border)',
          marginBottom: '1rem'
        }}>
          <button 
            onClick={() => setBillingCycle('monthly')}
            style={{ 
              padding: '0.5rem 1.5rem', 
              borderRadius: '12px', 
              border: 'none',
              fontSize: '0.85rem',
              fontWeight: 700,
              cursor: 'pointer',
              background: billingCycle === 'monthly' ? 'white' : 'transparent',
              color: billingCycle === 'monthly' ? 'var(--color-dark)' : 'var(--color-muted)',
              boxShadow: billingCycle === 'monthly' ? '0 4px 12px rgba(0,0,0,0.05)' : 'none',
              transition: 'all 0.2s'
            }}
          >
            {t('pricing.billing.monthly')}
          </button>
          <button 
            onClick={() => setBillingCycle('annual')}
            style={{ 
              padding: '0.5rem 1.5rem', 
              borderRadius: '12px', 
              border: 'none',
              fontSize: '0.85rem',
              fontWeight: 700,
              cursor: 'pointer',
              background: billingCycle === 'annual' ? 'white' : 'transparent',
              color: billingCycle === 'annual' ? 'var(--color-dark)' : 'var(--color-muted)',
              boxShadow: billingCycle === 'annual' ? '0 4px 12px rgba(0,0,0,0.05)' : 'none',
              transition: 'all 0.2s'
            }}
          >
            {t('pricing.billing.annual')} <span className="text-leaf dark:text-leaf-light" style={{ fontSize: '0.75rem' }}>{t('pricing.billing.discount')}</span>
          </button>
        </div>
      </div>

      {/* Plans Grid */}
      <div style={{ 
        display: 'grid', 
        gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', 
        gap: '2rem',
        alignItems: 'stretch'
      }}>
        {plans.map((plan, idx) => {
          const isCurrent = plan.id === currentTier;
          const renewable = canRenew(plan);
          const locked = isCurrent && !renewable;
          return (
          <div key={plan.id} className="glass-card animate-fade-in-up" style={{ 
            padding: '2.5rem 2rem', 
            position: 'relative',
            display: 'flex',
            flexDirection: 'column',
            animationDelay: `${idx * 0.1}s`,
            border: plan.popular ? '2px solid var(--color-gold)' : '1px solid var(--color-glass-border)',
            background: plan.dark ? 'linear-gradient(180deg, var(--color-midnight), #1c3545)' : 'var(--color-glass-bg)',
            color: plan.dark ? 'white' : 'var(--color-text)'
          }}>
            {plan.popular && (
              <div style={{ 
                position: 'absolute',
                top: '1rem',
                right: '1rem',
                background: 'var(--color-gold)',
                color: 'white',
                padding: '0.25rem 1rem',
                borderRadius: '999px',
                fontSize: '0.7rem',
                fontWeight: 700,
                textTransform: 'uppercase',
                whiteSpace: 'nowrap',
                boxShadow: '0 4px 12px rgba(201,150,58,0.3)'
              }}>
                {plan.popularBadge}
              </div>
            )}

            <div style={{ marginBottom: '2rem' }}>
              <div style={{ 
                width: '48px', 
                height: '48px', 
                borderRadius: '14px', 
                background: plan.dark ? 'rgba(255,255,255,0.1)' : `${plan.color}15`,
                display: 'flex', 
                alignItems: 'center', 
                justifyContent: 'center',
                color: plan.dark ? 'var(--color-gold)' : plan.color,
                marginBottom: '1.5rem'
              }}>
                <plan.icon size={26} />
              </div>
              <h3 style={{ fontSize: '1.5rem', fontWeight: 700, marginBottom: '0.5rem' }}>{plan.name}</h3>
              <p style={{ fontSize: '0.9rem', opacity: 0.7, marginBottom: '1.5rem' }}>{plan.desc}</p>
              
              <div style={{ display: 'flex', alignItems: 'baseline', gap: '0.25rem' }}>
                <span style={{ fontSize: '2rem', fontWeight: 700 }}>{plan.price}</span>
                <span style={{ fontSize: '0.9rem', fontWeight: 700, opacity: 0.7 }}>MT</span>
                <span style={{ fontSize: '0.85rem', opacity: 0.5 }}>{t('pricing.billing.per_month')}</span>
              </div>
              {plan.price > 0 && (
                <div style={{ fontSize: '0.8rem', fontWeight: 700, opacity: 0.75, marginTop: '0.25rem' }}>
                  {t('pricing.billing.per_day', { amount: Math.round(plan.price / DAYS_PER_MONTH) })}
                </div>
              )}
              {billingCycle === 'annual' && plan.price > 0 && (
                <div className="text-leaf dark:text-leaf-light" style={{ fontSize: '0.75rem', fontWeight: 700, marginTop: '0.25rem' }}>
                  {t('pricing.billing.annual_total', { total: plan.price * 12 })}
                </div>
              )}
            </div>

            <div style={{ flex: 1, marginBottom: '2.5rem' }}>
              <div style={{ fontSize: '0.75rem', fontWeight: 700, opacity: 0.6, textTransform: 'uppercase', letterSpacing: '1px', marginBottom: '1rem' }}>
                {t('pricing.includes')}
              </div>
              <ul style={{ listStyle: 'none', display: 'grid', gap: '0.75rem' }}>
                {plan.features.map((feat, i) => (
                  <li key={i} style={{ display: 'flex', gap: '0.75rem', fontSize: '0.88rem', alignItems: 'flex-start' }}>
                    <div style={{ 
                      width: '18px', 
                      height: '18px', 
                      borderRadius: '50%', 
                      background: plan.dark ? 'var(--color-leaf)' : 'var(--color-leaf)20',
                      color: 'var(--color-leaf)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      flexShrink: 0,
                      marginTop: '0.25rem'
                    }}>
                      <Check size={12} strokeWidth={3} />
                    </div>
                    {feat}
                  </li>
                ))}
              </ul>
            </div>

            <button
              type="button"
              onClick={() => handleChoosePlan(plan)}
              disabled={locked || !plan.premium || Boolean(checkoutPlan)}
              aria-busy={checkoutPlan === plan.id}
              className={plan.premium && !locked ? (plan.popular ? 'btn btn-primary' : 'btn btn-secondary') : 'btn btn-ghost'}
              style={{ 
              width: '100%', 
              padding: '1rem', 
              fontSize: '0.95rem',
              background: plan.premium && !locked ? (plan.dark ? (plan.popular ? 'var(--color-gold)' : 'rgba(255,255,255,0.1)') : undefined) : 'rgba(0,0,0,0.05)',
              cursor: locked || !plan.premium ? 'default' : 'pointer',
              color: plan.dark ? (plan.popular ? 'var(--color-dark)' : 'var(--color-gold-light)') : undefined
            }}>
              {checkoutPlan === plan.id ? t('pricing.payment.opening') : renewable ? t('pricing.renew', { date: expiresLabel }) : isCurrent ? t('pricing.current') : plan.buttonText} {plan.premium && !locked && <ArrowRight size={18} />}
            </button>
          </div>
          );
        })}
      </div>

      {/* Local payment + human contact */}
      <div className="glass-card" style={{ marginTop: '3rem', padding: '1.5rem 2rem', display: 'flex', flexWrap: 'wrap', gap: '1.5rem', alignItems: 'center', justifyContent: 'space-between' }}>
        <div style={{ display: 'flex', gap: '1rem', alignItems: 'center', flex: '1 1 320px' }}>
          <Smartphone size={32} color="var(--color-leaf)" style={{ flexShrink: 0 }} />
          <div>
            <h4 style={{ fontSize: '1rem', fontWeight: 700 }}>{t('pricing.payment.title')}</h4>
            <p style={{ fontSize: '0.85rem', color: 'var(--color-muted)' }}>{t('pricing.payment.desc')}</p>
          </div>
        </div>
        {supportUrl && (
          <a href={supportUrl} target="_blank" rel="noopener noreferrer" className="btn btn-ghost" style={{ display: 'inline-flex', alignItems: 'center', gap: '0.5rem' }}>
            <MessageCircle size={18} /> {t('pricing.payment.whatsapp')}
          </a>
        )}
      </div>

      {/* Footer / FAQ / Trust */}
      <div style={{ marginTop: '5rem', display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(250px, 1fr))', gap: '2rem' }}>
        <div className="glass-card" style={{ padding: '1.5rem', display: 'flex', gap: '1rem', alignItems: 'center' }}>
          <Shield size={32} color="var(--color-ocean)" />
          <div>
            <h4 style={{ fontSize: '0.9rem', fontWeight: 700 }}>{t('pricing.trust.security_title')}</h4>
            <p style={{ fontSize: '0.75rem', color: 'var(--color-muted)' }}>{t('pricing.trust.security_desc')}</p>
          </div>
        </div>
        <div className="glass-card" style={{ padding: '1.5rem', display: 'flex', gap: '1rem', alignItems: 'center' }}>
          <Globe size={32} color="var(--color-gold)" />
          <div>
            <h4 style={{ fontSize: '0.9rem', fontWeight: 700 }}>{t('pricing.trust.local_title')}</h4>
            <p style={{ fontSize: '0.75rem', color: 'var(--color-muted)' }}>{t('pricing.trust.local_desc')}</p>
          </div>
        </div>
        <div className="glass-card" style={{ padding: '1.5rem', display: 'flex', gap: '1rem', alignItems: 'center' }}>
          <Zap size={32} color="var(--color-sky)" />
          <div>
            <h4 style={{ fontSize: '0.9rem', fontWeight: 700 }}>{t('pricing.trust.cancel_title')}</h4>
            <p style={{ fontSize: '0.75rem', color: 'var(--color-muted)' }}>{t('pricing.trust.cancel_desc')}</p>
          </div>
        </div>
      </div>
    </div>
  );
}
