import http from '@/axios/index.js'

export const socialContentList = (params = {}) => http.get('/social-content', {params})
export const socialContentCreate = (data) => http.post('/social-content', data)
export const socialContentUpdate = (id, data) => http.put(`/social-content/${id}`, data)
export const socialContentDelete = (id) => http.delete(`/social-content/${id}`)
