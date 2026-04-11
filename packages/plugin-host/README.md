# @rorschach/plugin-host

`@rorschach/plugin-host` provides the editor plugin registry and lifecycle APIs.

## Lifecycle API

- `register(plugin)`: add a plugin to the registry after metadata validation.
- `list()`: list all registered plugins in registration order.
- `get(name)`: get a registered plugin by name.
- `activate(name)`: activate a registered plugin.
- `deactivate(name)`: deactivate an active plugin.
- `listActive()`: list active plugins in activation order.

## Plugin Contract

Plugins implement `RorschachPlugin` with required metadata:

- `name` (required)
- `version` (required)

Optional editor extension points:

- `extensions`: TipTap extensions such as marks, nodes, and behaviors.
- `commands`: editor commands exposed by the plugin.
- `onActivate` / `onDeactivate`: lifecycle hooks for setup and teardown.

## Plugin Boundaries

The plugin API is editor-only by design.

- Allowed: TipTap editor extensions and editor command registration.
- Disallowed: app shell modifications, including sidebar, menus, toolbar, window controls, and routing.

These boundaries keep the API stable and prevent plugins from mutating shell-level UX.
