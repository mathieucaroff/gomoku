import { MasterBoard } from "./board"
import { Threat } from "./patterns"

/** Thrown to stop a search when its time is over */
export class Aborted extends Error {}

/** How deep the searches go, in moves of the attacker */
const MAX_LEVEL = 64

/**
 * Threat-space search: wins made of threats the opponent must answer.
 *
 * - VCF, victory by continuous fours: every move of the attacker is a four,
 *   so the reply is forced.
 * - VCT, victory by continuous threats: fours and open threes, with every
 *   defense tried, including the defender's own fours.
 */
export class ThreatSearch {
  private buffers: Int16Array[] = []
  // positions known to have no VCF, by hash
  private vcfFailLo = new Int32Array(1 << 16)
  private vcfFailHi = new Int32Array(1 << 16)
  private stamp = 0
  private marks: Int32Array
  private scores: Int32Array
  nodes = 0
  deadline = Infinity

  constructor(private board: MasterBoard) {
    let area = board.cells.length
    for (let k = 0; k < MAX_LEVEL; k++) {
      this.buffers.push(new Int16Array(area))
    }
    this.marks = new Int32Array(area)
    this.scores = new Int32Array(area)
  }

  private tick() {
    if ((++this.nodes & 1023) === 0 && Date.now() > this.deadline) {
      throw new Aborted()
    }
  }

  /**
   * A first move of a VCF of the attacker, or -1 when there is none within
   * `depth` fours. The attacker is to move.
   */
  vcf(attacker: number, depth: number, level = 0): number {
    this.tick()
    let board = this.board
    let defender = 3 - attacker
    if (board.count(attacker, Threat.FIVE) > 0) return board.findFive(attacker)
    let moves = this.buffers[level]
    let n: number
    let defenderFives = board.count(defender, Threat.FIVE)
    if (defenderFives > 1) return -1
    if (defenderFives === 1) {
      // only a block which makes a four keeps the initiative
      let block = board.findFive(defender)
      if (board.threatAt(block, attacker) < Threat.FOUR) return -1
      moves[0] = block
      n = 1
    } else {
      n = board.squaresWithThreat(attacker, Threat.FOUR, moves)
      for (let k = 0; k < n; k++) {
        if (board.threatAt(moves[k], attacker) >= Threat.WIN_NEXT) {
          return moves[k]
        }
      }
    }
    if (depth <= 0 || n === 0 || level >= MAX_LEVEL - 1) return -1

    let slot = (board.hashLo ^ (attacker * 0x9e3779b9)) & 0xffff
    let check = board.hashHi ^ depth
    if (
      this.vcfFailLo[slot] === board.hashLo &&
      this.vcfFailHi[slot] === check
    ) {
      return -1
    }

    for (let k = 0; k < n; k++) {
      let move = moves[k]
      board.play(move, attacker)
      let win = -1
      if (board.count(defender, Threat.FIVE) === 0) {
        if (board.count(attacker, Threat.FIVE) >= 2) {
          win = move
        } else {
          let block = board.fiveAround(move, attacker)
          if (block >= 0) {
            board.play(block, defender)
            if (this.vcf(attacker, depth - 1, level + 1) >= 0) win = move
            board.undo()
          }
        }
      }
      board.undo()
      if (win >= 0) return win
    }
    this.vcfFailLo[slot] = board.hashLo
    this.vcfFailHi[slot] = check
    return -1
  }

  /**
   * A first move of a VCT of the attacker, or -1 when there is none within
   * `depth` threats. The attacker is to move.
   */
  vct(attacker: number, depth: number, level = 0): number {
    this.tick()
    let board = this.board
    let defender = 3 - attacker
    if (board.count(attacker, Threat.FIVE) > 0) return board.findFive(attacker)
    let defenderFives = board.count(defender, Threat.FIVE)
    if (defenderFives > 1 || level >= MAX_LEVEL - 2) return -1
    if (defenderFives === 1) {
      // a forced block, after which the attack must go on
      let block = board.findFive(defender)
      board.play(block, attacker)
      let win = this.defends(attacker, depth, level + 1)
      board.undo()
      return win ? block : -1
    }
    if (board.maxThreat(attacker) >= Threat.WIN_NEXT) {
      let moves = this.buffers[level]
      board.squaresWithThreat(attacker, Threat.WIN_NEXT, moves)
      return moves[0]
    }
    let vcf = this.vcf(attacker, 8, level)
    if (vcf >= 0) return vcf
    if (depth <= 0) return -1

    // fours, and open threes, strongest first
    let moves = this.buffers[level]
    let n = board.squaresWithThreat(attacker, Threat.OPEN_THREE, moves)
    let scores = this.scores
    for (let k = 0; k < n; k++) {
      scores[moves[k]] =
        board.squareScore(moves[k], attacker) +
        board.squareScore(moves[k], defender)
    }
    let order = Array.from(moves.subarray(0, n)).sort(
      (a, b) => scores[b] - scores[a],
    )
    for (let k = 0; k < Math.min(order.length, 10); k++) {
      let move = order[k]
      board.play(move, attacker)
      let win = this.defends(attacker, depth - 1, level + 1)
      board.undo()
      if (win) return move
    }
    return -1
  }

  /**
   * Whether the attacker wins whatever the defender, who is to move, plays
   * against the threat on the board
   */
  private defends(attacker: number, depth: number, level: number): boolean {
    this.tick()
    let board = this.board
    let defender = 3 - attacker
    if (board.count(defender, Threat.FIVE) > 0) return false
    let attackerFives = board.count(attacker, Threat.FIVE)
    if (attackerFives >= 2) return true
    let moves = this.buffers[level]
    let n = 0
    if (attackerFives === 1) {
      moves[n++] = board.findFive(attacker)
    } else if (board.maxThreat(attacker) >= Threat.WIN_NEXT) {
      // every defense takes a square of the coming four, or makes a four
      let stamp = ++this.stamp
      let squares = this.buffers[level + 1]
      for (let [color, minimum] of [
        [attacker, Threat.FOUR],
        [defender, Threat.FOUR],
      ]) {
        let count = board.squaresWithThreat(color, minimum, squares)
        for (let k = 0; k < count; k++) {
          if (this.marks[squares[k]] !== stamp) {
            this.marks[squares[k]] = stamp
            moves[n++] = squares[k]
          }
        }
      }
    } else {
      return false
    }
    // copied, as the next levels use the buffers
    let defenses = Array.from(moves.subarray(0, n))
    for (let defense of defenses) {
      board.play(defense, defender)
      let win = this.vct(attacker, depth, level + 1) >= 0
      board.undo()
      if (!win) return false
    }
    return true
  }
}
