import { isPlatformBrowser } from '@angular/common'
import {
  inject,
  PLATFORM_ID,
  provideAppInitializer,
  type EnvironmentProviders
} from '@angular/core'
import { NavigationEnd, Router } from '@angular/router'
import { routeTracker, type RealUsersOptions } from '../browser/rum/start'
import { angularRoute } from './route'

export const provideRealUsers = (
  options: RealUsersOptions
): EnvironmentProviders =>
  provideAppInitializer(() => {
    if (!isPlatformBrowser(inject(PLATFORM_ID))) return
    const router = inject(Router)
    const track = routeTracker({ ...options, framework: 'angular' })
    router.events.subscribe((event) => {
      if (event instanceof NavigationEnd) {
        track(angularRoute(router.routerState.snapshot.root))
      }
    })
  })
