import http from '@/axios/index.js'
export const whatsappStatus = () => http.get('/whatsapp/status')
export const whatsappConversations = (params = {}) => http.get('/whatsapp/conversations', {params})
export const whatsappMessages = id => http.get(`/whatsapp/messages/${id}`)
export const whatsappSend = data => http.post('/whatsapp/send', data)
export const whatsappAssignees = () => http.get('/whatsapp/assignees')
export const whatsappAssign = (id, assignedTo) => http.put(`/whatsapp/conversations/${id}/assign`, {assigned_to: assignedTo})
export const whatsappSetState = (id, status) => http.put(`/whatsapp/conversations/${id}/state`, {status})
export const whatsappUpdateDetails = (id, data) => http.put(`/whatsapp/conversations/${id}/details`, data)
