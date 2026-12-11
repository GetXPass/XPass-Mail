import http from '@/axios/index.js'

export function leadsList(params) {
    return http.get('/crm/leads', { params });
}

export function leadFollowupsList(params) {
    return http.get('/crm/followups', { params });
}

export function leadsCreate(data) {
    return http.post('/crm/leads', data);
}

export function leadGet(id) {
    return http.get(`/crm/leads/${id}`);
}

export function leadsUpdate(id, data) {
    return http.put(`/crm/leads/${id}`, data);
}

export function leadsAssign(id, assignee_id) {
    return http.put(`/crm/leads/${id}/assignee`, { assignee_id });
}

export function leadsDelete(id) {
    return http.delete(`/crm/leads/${id}`);
}

export function leadsVerifyEmail(email) {
    return http.post('/crm/leads/verify-email', { email });
}

export function leadFollowupCreate(id, data) {
    return http.put(`/crm/leads/${id}/followups`, data);
}

export function leadFollowupUpdate(leadId, followupId, data) {
    return http.put(`/crm/leads/${leadId}/followups/${followupId}`, data);
}
