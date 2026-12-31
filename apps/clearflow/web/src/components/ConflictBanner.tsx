export interface ConflictBannerProps {
  readonly conflictedCount: number;
  readonly savedCount: number;
  readonly onReloadLatest: () => void;
  readonly onDismiss: () => void;
}

export function ConflictBanner(props: ConflictBannerProps) {
  return (
    <div class="cf-banner cf-banner-warn" role="alert">
      <div>
        <strong>
          {props.savedCount > 0 ? `${String(props.savedCount)} saved, ` : ''}
          {props.conflictedCount} order{props.conflictedCount === 1 ? '' : 's'} changed by another reviewer
        </strong>
        <div class="cf-cell-sub" style={{ 'margin-top': '2px' }}>
          Load the latest values before saving those changes again.
        </div>
      </div>

      <div class="cf-control-group">
        <button type="button" class="cf-btn cf-btn-sm cf-btn-primary" onClick={props.onReloadLatest}>
          Load latest
        </button>
        <button type="button" class="cf-btn cf-btn-sm" onClick={props.onDismiss}>
          Dismiss
        </button>
      </div>
    </div>
  );
}
