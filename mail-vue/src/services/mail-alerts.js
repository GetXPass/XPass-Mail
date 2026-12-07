import { ElNotification } from 'element-plus'
import router from '@/router/index.js'
import { mailAlertWs } from '@/websocket/client.js'
import {pushConfig, savePushSubscription} from '@/request/push.js'

const ALERTS_KEY = 'xpass-mail-alerts-enabled'
let active = false

function alertsEnabled() {
  return localStorage.getItem(ALERTS_KEY) !== '0'
}

function notificationBody(event) {
  const sender = String(event?.sender || '').trim()
  const subject = String(event?.subject || '').trim()
  if (sender && subject) return `${sender}\n${subject}`
  return subject || sender || 'A new message has arrived.'
}

function openInbox() {
  router.push({name: 'email'}).catch(() => {})
}

function showMailAlert(event) {
  if (event?.type === 'new_whatsapp') {
    const body = [event.contact, event.body].filter(Boolean).join(' — ') || 'A new WhatsApp message has arrived.'
    const open = () => router.push({name: 'whatsapp'}).catch(() => {})
    window.dispatchEvent(new CustomEvent('whatsapp:arrived', {detail: event}))
    if (document.visibilityState !== 'visible' && window.Notification?.permission === 'granted') {
      const notice = new Notification('New WhatsApp message', {body, icon: '/favicon.ico', tag: `xpass-whatsapp-${event.conversationId || Date.now()}`})
      notice.onclick = () => { window.focus(); open(); notice.close() }
    } else {
      ElNotification({title: 'New WhatsApp message', message: body, type: 'success', duration: 7000, position: 'top-right', onClick: open})
    }
    return
  }
  window.dispatchEvent(new CustomEvent('mail:arrived', {detail: event || {}}))

  const body = notificationBody(event)
  if (document.visibilityState !== 'visible' && window.Notification?.permission === 'granted') {
    const notice = new Notification('New mail in XPass HQ', {
      body,
      icon: '/favicon.ico',
      tag: `xpass-mail-${event?.emailId || Date.now()}`,
    })
    notice.onclick = () => {
      window.focus()
      openInbox()
      notice.close()
    }
    return
  }

  ElNotification({
    title: 'New mail',
    message: body,
    type: 'info',
    duration: 7000,
    position: 'top-right',
    onClick: openInbox,
  })
}

export function startMailAlerts(isEnabled = alertsEnabled) {
  if (active) return
  active = true
  mailAlertWs.start({
    isEnabled,
    onMessage: showMailAlert,
    onReconnect: () => window.dispatchEvent(new Event('mailbox:updated')),
  })
}

export function stopMailAlerts() {
  if (!active) return
  active = false
  mailAlertWs.stop()
}

export async function enableDeviceMailAlerts() {
  localStorage.setItem(ALERTS_KEY, '1')
  mailAlertWs.sync()
  if (!('Notification' in window)) return {supported: false, permission: 'unsupported'}
  const permission = Notification.permission === 'granted' ? 'granted' : await Notification.requestPermission()
  if (permission !== 'granted') return {supported: true, permission, background: false}
  let background = false
  try {
    const config = await pushConfig()
    if (config?.configured && config.publicKey && 'serviceWorker' in navigator && 'PushManager' in window) {
      const registration = await navigator.serviceWorker.ready
      let subscription = await registration.pushManager.getSubscription()
      if (!subscription) {
        subscription = await registration.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: base64UrlBytes(config.publicKey),
        })
      }
      await savePushSubscription(subscription.toJSON())
      background = true
    }
  } catch (error) {
    console.error('Background mail alerts could not be enabled:', error)
  }
  return {supported: true, permission, background}
}

function base64UrlBytes(value) {
  const padding = '='.repeat((4 - value.length % 4) % 4)
  const base64 = (value + padding).replace(/-/g, '+').replace(/_/g, '/')
  return Uint8Array.from(atob(base64), char => char.charCodeAt(0))
}

export function deviceMailAlertState() {
  if (!('Notification' in window)) return 'unsupported'
  return Notification.permission
}
