import http from '@/axios/index.js'

export function projectsList(params) {
    return http.get('/projects', { params });
}

export function projectsCreate(data) {
    return http.post('/projects', data);
}

export function projectsUpdate(id, data) {
    return http.put(`/projects/${id}`, data);
}

export function projectsDelete(id) {
    return http.delete(`/projects/${id}`);
}

export function projectGet(id) {
    return http.get(`/projects/${id}`);
}

export function projectTasks(id) {
    return http.get(`/projects/${id}/tasks`);
}

export function projectTaskCreate(id, data) {
    return http.post(`/projects/${id}/tasks`, data);
}

export function projectTaskUpdate(id, taskId, data) {
    return http.put(`/projects/${id}/tasks/${taskId}`, data);
}

export function projectTaskDelete(id, taskId) {
    return http.delete(`/projects/${id}/tasks/${taskId}`);
}
