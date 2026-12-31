import { delivery, targetFor } from '../src/core/match.js'

// A test feed starts in midair, without a server or a racket.
export function feed(game, cmd) {
  const end = targetFor(cmd, false, game.ball.p.z)
  end.x *= -1
  game.startFlight(1, cmd.type, 0, delivery(game.ball.p, end, cmd.type, 0.4 * cmd.charge))
}
