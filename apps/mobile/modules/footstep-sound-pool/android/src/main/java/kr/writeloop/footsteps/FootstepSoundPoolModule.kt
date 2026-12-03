package kr.writeloop.footsteps

import android.media.AudioAttributes
import android.media.SoundPool
import android.net.Uri
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

private class FootstepBank {
  private val pool = SoundPool.Builder()
    .setMaxStreams(4)
    .setAudioAttributes(AudioAttributes.Builder()
      .setUsage(AudioAttributes.USAGE_GAME)
      .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
      .build())
    .build()
  private val samples = mutableMapOf<Int, Int>()
  private val ready = mutableSetOf<Int>()

  init {
    pool.setOnLoadCompleteListener { _, soundId, status ->
      if (status == 0) synchronized(ready) { ready.add(soundId) }
    }
  }

  fun load(asset: Int, path: String) {
    samples[asset] = pool.load(path, 1)
  }

  fun play(asset: Int, volume: Float) {
    val sound = samples[asset] ?: return
    if (synchronized(ready) { sound in ready }) {
      pool.play(sound, volume, volume, 1, 0, 1f)
    }
  }

  fun release() {
    pool.setOnLoadCompleteListener(null)
    pool.release()
  }
}

class FootstepSoundPoolModule : Module() {
  private val banks = mutableMapOf<Int, FootstepBank>()
  private var foreground = true

  override fun definition() = ModuleDefinition {
    Name("FootstepSoundPool")

    AsyncFunction("loadAsync") { session: Int, asset: Int, fileUri: String ->
      val uri = Uri.parse(fileUri)
      require(uri.scheme == "file")
      val path = requireNotNull(uri.path)
      synchronized(banks) {
        if (foreground) banks.getOrPut(session) { FootstepBank() }.load(asset, path)
      }
    }

    AsyncFunction("playAsync") { session: Int, asset: Int, volume: Double ->
      synchronized(banks) { banks[session]?.play(asset, volume.toFloat()) }
      Unit
    }

    AsyncFunction("releaseAsync") { session: Int ->
      synchronized(banks) { banks.remove(session)?.release() }
      Unit
    }

    OnActivityEntersBackground {
      synchronized(banks) {
        foreground = false
        releaseAll()
      }
    }
    OnActivityEntersForeground { synchronized(banks) { foreground = true } }
    OnDestroy { synchronized(banks) { releaseAll() } }
  }

  private fun releaseAll() {
    banks.values.forEach { it.release() }
    banks.clear()
  }
}
