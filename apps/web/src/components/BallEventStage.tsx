import type { BallEvent } from '@krikbuzz/shared';

export function BallEventStage({ latestBall: ball }: { latestBall: BallEvent | null }) {
  const event = !ball
    ? 'Ready'
    : ball.isWicket
      ? 'Wicket'
      : ball.runsOffBat === 6
        ? 'Six'
        : ball.runsOffBat === 4
          ? 'Four'
          : ball.extraType === 'NB'
            ? 'No ball'
            : ball.extraType === 'WD'
              ? 'Wide'
              : ball.label;
  const text = !ball
    ? 'Waiting for the next delivery'
    : ball.isWicket
      ? [ball.dismissedBatterName || ball.batsmanName, ball.dismissalText].filter(Boolean).join(' · ')
      : ball.commentary || ball.bowlerName + ' to ' + ball.batsmanName + ' · ' + ball.label;
  return (
    <div className="last-delivery" role="status" aria-live="polite" aria-atomic="true">
      <img src="/brand/ball.webp" alt="" width="38" height="38" />
      <strong key={ball?.seq} data-kind={event}>
        {event}
      </strong>
      <span>{ball ? ball.over - 1 + '.' + ball.ballInOver : '—'}</span>
      <p title={text}>{text}</p>
      <small>{ball ? 'Seq #' + ball.seq : 'Live feed'}</small>
    </div>
  );
}
