import {
  createBackCancelGuard,
  createNavigationDebounce,
} from '../navigationGuard';

describe('navigationGuard', () => {
  it('debounces duplicate route pushes within the window and allows after window', () => {
    let now = 1000;
    const debounce = createNavigationDebounce(400, () => now);
    const fn = jest.fn();

    expect(debounce.run('MemoryDetail:1', fn)).toBe(true);
    expect(debounce.run('MemoryDetail:1', fn)).toBe(false);
    expect(debounce.run('SettingsAuth', fn)).toBe(true);

    now += 450;
    expect(debounce.run('SettingsAuth', fn)).toBe(true);
    expect(fn).toHaveBeenCalledTimes(3);

    debounce.reset();
    expect(debounce.run('SettingsAuth', fn)).toBe(true);
  });

  it('closes modal or cancels active stream on hardware back', () => {
    const stopStreaming = jest.fn();
    let modalOpen = true;
    let streaming = true;

    const handler = createBackCancelGuard(
      () => streaming,
      stopStreaming,
      () => {
        if (modalOpen) {
          modalOpen = false;
          return true;
        }
        return false;
      },
    );

    expect(handler()).toBe(true);
    expect(stopStreaming).not.toHaveBeenCalled();

    expect(handler()).toBe(true);
    expect(stopStreaming).toHaveBeenCalledTimes(1);

    streaming = false;
    expect(handler()).toBe(false);
  });
});
