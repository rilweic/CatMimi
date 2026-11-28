# Layered Secure Input Suppression Across macOS and Windows

Because macOS provides a system-wide `IsSecureEventInputEnabled()` check while Windows has no equivalent global flag, we implement Secure Input Suppression as a platform-layered rule: exact OS secure-input detection on macOS, and Windows UI Automation (`IsPassword`) combined with default rules for common password managers/terminals plus a one-click mute toggle on Windows. Real key labels are withheld from Key Bubbles whenever suppression is active, while paw animation continues normally.

## Considered Options

- **Disable single-key Key Bubbles by default on Windows**: Eliminates password leakage risk entirely, but degrades parity with macOS and removes a signature Clack-Clack interaction.
- **Manual toggle only on Windows**: Simpler implementation, but leaves everyday browser and desktop password fields unprotected by default.
