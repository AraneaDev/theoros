import '@fontsource-variable/inter'
import '@fontsource-variable/jetbrains-mono'
import DefaultTheme from 'vitepress/theme-without-fonts'
import type { Theme } from 'vitepress'
import './style.css'

import CustomLayout from './CustomLayout.vue'
import FeatureGrid from './components/FeatureGrid.vue'
import FeatureCard from './components/FeatureCard.vue'
import HighlightBox from './components/HighlightBox.vue'
import Screenshot from './components/Screenshot.vue'
import ScreenshotPair from './components/ScreenshotPair.vue'
import ScreenshotGallery from './components/ScreenshotGallery.vue'
import ArchitectureFlow from './components/ArchitectureFlow.vue'
import CoverPage from './components/CoverPage.vue'
import SectionHeader from './components/SectionHeader.vue'

export default {
  extends: DefaultTheme,
  Layout: CustomLayout,
  enhanceApp({ app }) {
    app.component('FeatureGrid', FeatureGrid)
    app.component('FeatureCard', FeatureCard)
    app.component('HighlightBox', HighlightBox)
    app.component('Screenshot', Screenshot)
    app.component('ScreenshotPair', ScreenshotPair)
    app.component('ScreenshotGallery', ScreenshotGallery)
    app.component('ArchitectureFlow', ArchitectureFlow)
    app.component('CoverPage', CoverPage)
    app.component('SectionHeader', SectionHeader)
  },
} satisfies Theme
