import http from '@/axios/index.js'
export const whatsappStatus = () => http.get('/whatsapp/status')
export const whatsappConversations = (params = {}) => http.get('/whatsapp/conversations', {params})
export const whatsappMessages = id => http.get(`/whatsapp/messages/${id}`)
export const whatsappSend = data => http.post('/whatsapp/send', data)
