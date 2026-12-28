<script lang="ts" setup>
import { getExportUrl, auth, type Project } from '../../api';
import { useToast } from '../../composables/useToast';
import BaseCard from '../ui/BaseCard.vue';
import ActionButton from '../ui/ActionButton.vue';

const toast = useToast();

const props = defineProps<{
    project: Project;
}>();

function downloadExport(format: 'json' | 'csv') {
    const url = getExportUrl(props.project.id, format);
    const token = auth.token;

    fetch(url, {
        headers: {
            'Authorization': `Bearer ${token}`
        }
    })
    .then(response => {
        if (!response.ok) throw new Error('Export failed');
        return response.blob();
    })
    .then(blob => {
        const blobUrl = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = blobUrl;
        a.download = `${props.project.name.replace(/[^a-zA-Z0-9-_]/g, '_')}_events.${format}`;
        document.body.append(a);
        a.click();
        a.remove();
        URL.revokeObjectURL(blobUrl);
    })
    .catch(() => {
        toast.error('Failed to export data. Please try again.');
    });
}
</script>

<template>
    <BaseCard title="Export Data">
            <p class="text-text-muted text-sm mb-4">Download all event data for this project.</p>
            <div class="flex gap-3">
                <ActionButton variant="primary" size="sm" @click="downloadExport('json')">
                    <template #icon><svg class="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" /><polyline points="7 10 12 15 17 10" /><line x1="12" y1="15" x2="12" y2="3" /></svg></template>
                    Export JSON
                </ActionButton>
                <ActionButton variant="secondary" size="xs" @click="downloadExport('csv')">
                    <template #icon><svg class="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" /><polyline points="7 10 12 15 17 10" /><line x1="12" y1="15" x2="12" y2="3" /></svg></template>
                    Export CSV
                </ActionButton>
            </div>
    </BaseCard>
</template>
