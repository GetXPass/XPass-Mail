import http from '@/axios/index.js'

export const pushConfig = () => http.get('/push/config')
export const savePushSubscription = subscription => http.post('/push/subscriptions', subscription)
