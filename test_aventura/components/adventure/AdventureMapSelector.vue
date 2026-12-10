<script setup lang="ts">
/**
 * test_aventura/components/adventure/AdventureMapSelector.vue
 *
 * COMPACT HEADER MAP SELECTOR FOR CROQUIS KANTO
 *
 * Allows switching seamlessly between:
 *   - The active map currently loaded in Continent Studio
 *   - Any saved regional profile from localStorage (`store.savedProfiles`)
 *   - Canonical Kanto & Johto 400x400 presets
 *   - Imported JSON continent project files
 */

import { computed, useTemplateRef } from 'vue';

import { useRegionalContinentStudioStore } from '../../stores/continentStudioStore.ts';
import type { AdventureMapSelectionPayload } from '../../types/adventure/continentAdventureTypes.ts';
import type { CanonicalPresetId } from '../../types/map/canonicalPresetTypes.ts';

const props = defineProps<{
  readonly disabled?: boolean;
}>();

const emit = defineEmits<{
  (e: 'select-map', payload: AdventureMapSelectionPayload): void;
}>();

const store = useRegionalContinentStudioStore();
const jsonInputRef = useTemplateRef<HTMLInputElement>('jsonInputRef');

const selectedDropdownValue = computed<string>(() => {
  if (store.activeProjectId) return `profile:${store.activeProjectId}`;
  if (store.activeCanonicalPresetId) return `preset:${store.activeCanonicalPresetId}`;
  return 'active_studio';
});

function handleSelectChange(event: Event): void {
  const select = event.target as HTMLSelectElement;
  const val = select.value;
  if (!val || val === 'active_studio') {
    emit('select-map', { sourceKind: 'active_studio' });
    return;
  }
  if (val.startsWith('profile:')) {
    emit('select-map', {
      sourceKind: 'saved_profile',
      profileId: val.slice('profile:'.length)
    });
    return;
  }
  if (val === 'preset:kanto' || val === 'preset:johto' || val === 'preset:kanto_official') {
    const presetId: CanonicalPresetId =
      val === 'preset:kanto_official'
        ? 'kanto_official'
        : val === 'preset:johto'
          ? 'johto'
          : 'kanto';
    emit('select-map', {
      sourceKind: 'canonical_preset',
      presetId
    });
  }
}

function selectPreset(presetId: CanonicalPresetId): void {
  emit('select-map', {
    sourceKind: 'canonical_preset',
    presetId
  });
}

function toggleOfficialFillerMode(): void {
  store.setOfficialFillerMode(store.officialFillerMode === 'organic' ? 'original' : 'organic');
}

function triggerJsonImport(): void {
  jsonInputRef.value?.click();
}

function handleJsonFileChange(event: Event): void {
  const input = event.target as HTMLInputElement;
  const file = input.files?.[0];
  if (!file) return;

  const reader = new FileReader();
  reader.onload = (loadEvent) => {
    const content = loadEvent.target?.result;
    if (typeof content === 'string') {
      emit('select-map', {
        sourceKind: 'imported_json',
        jsonContent: content
      });
    }
  };
  reader.readAsText(file);
  input.value = '';
}
</script>

<template>
  <div class="adventure-map-selector" role="group" aria-label="Selector de mapa del continente">
    <select
      id="select-adventure-world-map"
      name="adventure-world-map"
      class="adventure-map-select"
      aria-label="Mapa cargado en aventura"
      :value="selectedDropdownValue"
      :disabled="props.disabled || store.isGenerating"
      @change="handleSelectChange"
    >
      <option value="active_studio">
        🌍 {{ store.projectName || `Mapa Activo (#${store.seed})` }}
      </option>
      <optgroup label="Regiones Oficiales">
        <option value="preset:kanto_official">🗺️ Kanto Oficial FireRed (410×400)</option>
        <option value="preset:kanto">🗺️ Kanto Canónico (400×400)</option>
        <option value="preset:johto">🗺️ Johto Canónico (400×400)</option>
      </optgroup>
      <optgroup v-if="store.savedProfiles.length > 0" label="Guardados en Continent Studio">
        <option
          v-for="profile in store.savedProfiles"
          :key="profile.id"
          :value="`profile:${profile.id}`"
        >
          💾 {{ profile.name }}
        </option>
      </optgroup>
    </select>

    <button
      id="btn-adventure-preset-kanto-official"
      v-gsap-hover="'button'"
      type="button"
      class="adventure-selector-pill is-desktop-only"
      :class="{
        'is-active': store.activeCanonicalPresetId === 'kanto_official' && !store.activeProjectId
      }"
      :disabled="props.disabled || store.isGenerating"
      title="Cargar Kanto Oficial FireRed (410×400)"
      @click="selectPreset('kanto_official')"
    >
      FireRed
    </button>

    <button
      id="btn-adventure-preset-kanto"
      v-gsap-hover="'button'"
      type="button"
      class="adventure-selector-pill is-desktop-only"
      :class="{ 'is-active': store.activeCanonicalPresetId === 'kanto' && !store.activeProjectId }"
      :disabled="props.disabled || store.isGenerating"
      title="Cargar Kanto canónico"
      @click="selectPreset('kanto')"
    >
      Kanto
    </button>

    <button
      id="btn-adventure-preset-johto"
      v-gsap-hover="'button'"
      type="button"
      class="adventure-selector-pill is-desktop-only"
      :class="{ 'is-active': store.activeCanonicalPresetId === 'johto' && !store.activeProjectId }"
      :disabled="props.disabled || store.isGenerating"
      title="Cargar Johto canónico"
      @click="selectPreset('johto')"
    >
      Johto
    </button>

    <template v-if="store.activeCanonicalPresetId === 'kanto_official'">
      <button
        id="btn-adventure-filler-mode"
        v-gsap-hover="'button'"
        type="button"
        class="adventure-selector-pill"
        :class="{ 'is-active': store.officialFillerMode === 'organic' }"
        :disabled="props.disabled || store.isGenerating"
        :title="
          store.officialFillerMode === 'organic'
            ? 'Cambiar entorno exterior a FireRed Original'
            : 'Cambiar entorno exterior a Kanto Orgánico'
        "
        @click="toggleOfficialFillerMode"
      >
        <span class="emoji">{{ store.officialFillerMode === 'organic' ? '🌿' : '🗺️' }}</span>
        <span class="adventure-selector-pill-label">{{
          store.officialFillerMode === 'organic' ? 'Orgánico' : 'Original'
        }}</span>
      </button>

      <button
        v-if="store.officialFillerMode === 'organic'"
        id="btn-adventure-filler-reroll"
        v-gsap-hover="'button'"
        type="button"
        class="adventure-selector-pill"
        :disabled="props.disabled || store.isGenerating"
        aria-label="Nueva semilla de entorno orgánico"
        :title="`Regenerar paisaje orgánico (semilla #${store.officialFillerSeed})`"
        @click="store.rerollOfficialFillerSeed()"
      >
        <span class="emoji">🎲</span>
      </button>
    </template>

    <button
      id="btn-adventure-import-json"
      v-gsap-hover="'button'"
      type="button"
      class="adventure-selector-pill"
      :disabled="props.disabled || store.isGenerating"
      aria-label="Importar mapa JSON desde archivo"
      title="Importar mapa JSON desde archivo"
      @click="triggerJsonImport"
    >
      <span class="emoji">📂</span>
      <span class="adventure-selector-pill-label">JSON</span>
    </button>

    <input
      id="input-adventure-import-json"
      ref="jsonInputRef"
      type="file"
      accept=".json,application/json"
      class="adventure-selector-file-input"
      aria-label="Importar archivo JSON de continente"
      @change="handleJsonFileChange"
    />
  </div>
</template>

<style scoped lang="scss">
@use '@/styles/core/tools' as *;

.adventure-map-selector {
  display: inline-flex;
  align-items: center;
  gap: $spacing-xs;
  padding: $spacing-2xs $spacing-xs;
  border: 2px solid color-mix(in sRGB, var(--slate-900) 45%, transparent);
  border-radius: $radius-xl;
  background-color: color-mix(in sRGB, var(--slate-900) 78%, transparent);
  flex: 1 1 auto;
  min-inline-size: 0;
  max-inline-size: 100%;
  backdrop-filter: Blur(6px);

  @media (width < 640px) {
    gap: $spacing-2xs;
    padding: 2px $spacing-2xs;
  }
}

.adventure-map-select {
  padding: $spacing-2xs $spacing-xs;
  border: 1px solid color-mix(in sRGB, var(--slate-400) 40%, transparent);
  border-radius: $radius-md;
  background-color: var(--slate-800);
  color: var(--white);
  font-size: var(--font-12);
  font-weight: $font-weight-bold;
  flex: 1 1 auto;
  min-inline-size: 0;
  max-inline-size: 11rem;
  text-overflow: ellipsis;
  cursor: pointer;

  @media (width < 640px) {
    padding: $spacing-2xs;
    flex: 1 1 0;
    max-inline-size: 100%;
    min-block-size: 36px;
  }

  &:focus-visible {
    outline: 2px solid var(--amber-400);
    outline-offset: 1px;
  }

  @supports (appearance: base-select) {
    appearance: base-select;

    &::picker(select) {
      padding: $spacing-xs;
      border: 2px solid color-mix(in sRGB, var(--amber-400) 55%, transparent);
      border-radius: $radius-lg;
      background-color: var(--slate-900);
      color: var(--white);
      appearance: base-select;
      box-shadow: var(--shadow-2xl);
    }

    &::picker-icon {
      color: var(--amber-300);
    }

    option {
      padding: $spacing-xs $spacing-sm;
      border-radius: $radius-md;
      background-color: var(--slate-900);
      color: var(--slate-100);
      font-weight: $font-weight-bold;
      cursor: pointer;

      &:hover,
      &:focus-visible {
        background-color: var(--slate-800);
        color: var(--amber-300);
      }

      &::checkmark {
        color: var(--amber-400);
      }
    }
  }
}

.adventure-selector-pill {
  display: inline-flex;
  justify-content: center;
  align-items: center;
  gap: $spacing-2xs;
  padding: $spacing-2xs $spacing-xs;
  border: 1px solid color-mix(in sRGB, var(--slate-400) 35%, transparent);
  border-radius: $radius-md;
  background-color: var(--slate-800);
  color: var(--slate-100);
  font-size: var(--font-11);
  font-weight: $font-weight-extrabold;
  flex-shrink: 0;
  letter-spacing: 0.03em;
  text-transform: uppercase;
  cursor: pointer;

  @media (width < 640px) {
    padding: $spacing-2xs;
    min-inline-size: 36px;
    min-block-size: 36px;
  }

  &:disabled {
    opacity: 0.45;
    cursor: not-allowed;
  }

  &.is-active {
    background-color: color-mix(in sRGB, var(--amber) 24%, transparent);
    color: var(--amber-300);
    border-color: var(--amber-400);
  }

  &.is-desktop-only {
    @media (width < 768px) {
      display: none;
    }
  }
}

.adventure-selector-pill-label {
  @media (width < 640px) {
    display: none;
  }
}

.adventure-selector-file-input {
  display: none;
}
</style>
