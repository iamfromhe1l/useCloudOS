# Window geometry and floating shell

Actual Containers in Core Chromium with synthetic inventory. Desktop 1440×900 and compact 390×844, each in dark and light. The default and maximized images show the same filtered application. The window-sizing scenario activates the controls by keyboard and checks native DOM identity, URL, search value, restored bounds, focus, forced colors, reduced motion and the user transparency setting. Normal motion is checked through the browser animation API.

Core owns the floating system bar, Dock, outer frame, titlebar, corner clipping and resize controls. AppLayout owns padding and nested content surfaces. The frame consumes the existing shared shape-large and shape-extra-large roles. Dock outer curvature adds the control inset and border to its shared inner radius. Maximizing uses available workspace beneath the system bar and temporarily hides Dock. Restore recalculates the normal responsive geometry.
