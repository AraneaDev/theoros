<script setup lang="ts">
import {
  Lock, Home, Zap, BarChart3, Save, Users, BellRing, Calendar, Monitor,
  Activity, Shield, FileText, MousePointer, MousePointerClick, ArrowDownUp, ClipboardEdit,
  AlertTriangle, Timer, Globe, LayoutGrid, Link, RotateCw, DollarSign,
  Puzzle, Coins, TrendingUp, Cookie, Ban, Clock, User, Container,
  Search, LockKeyhole, Key, Wrench, Radio, TestTube2, Check, BookOpen,
  HeartPulse, Star, ExternalLink, BadgeDollarSign, ShieldCheck,
  Code, Server, LayoutDashboard, FileCode, Cpu,
  type LucideIcon,
} from 'lucide-vue-next'

defineProps<{ name: string; size?: number }>()

const icons: Record<string, LucideIcon> = {
  lock: Lock, home: Home, zap: Zap, 'bar-chart': BarChart3, save: Save,
  users: Users, 'bell-ring': BellRing, calendar: Calendar, monitor: Monitor,
  activity: Activity, shield: Shield, 'file-text': FileText,
  'mouse-pointer': MousePointer, 'mouse-pointer-click': MousePointerClick,
  'arrow-down-up': ArrowDownUp,
  'clipboard-edit': ClipboardEdit, 'alert-triangle': AlertTriangle,
  timer: Timer, globe: Globe, 'layout-grid': LayoutGrid, link: Link,
  'rotate-cw': RotateCw, 'dollar-sign': DollarSign, puzzle: Puzzle,
  coins: Coins, 'trending-up': TrendingUp, cookie: Cookie, ban: Ban,
  clock: Clock, user: User, container: Container, search: Search,
  'lock-keyhole': LockKeyhole, key: Key, wrench: Wrench, radio: Radio,
  'test-tube': TestTube2, check: Check, 'book-open': BookOpen,
  'heart-pulse': HeartPulse, star: Star, 'external-link': ExternalLink,
  'badge-dollar': BadgeDollarSign, 'shield-check': ShieldCheck,
  code: Code, server: Server, 'layout-dashboard': LayoutDashboard,
  'file-code': FileCode, cpu: Cpu,
}
</script>

<template>
  <component v-if="icons[name]" :is="icons[name]" :size="size || 20" />
  <span v-else>{{ name }}</span>
</template>
