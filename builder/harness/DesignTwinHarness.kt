package com.trianglz.designtwin

import android.graphics.Bitmap
import android.graphics.Canvas
import android.view.View
import android.view.ViewGroup
import androidx.activity.ComponentActivity
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.requiredSize
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.graphics.isSpecified
import androidx.compose.ui.graphics.toArgb
import androidx.compose.ui.platform.ViewRootForTest
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.SemanticsActions
import androidx.compose.ui.semantics.SemanticsNode
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.semantics.getOrNull
import androidx.compose.ui.test.junit4.createAndroidComposeRule
import androidx.compose.ui.text.TextLayoutResult
import androidx.compose.ui.unit.dp
import androidx.core.graphics.Insets
import androidx.core.view.ViewCompat
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import com.trianglz.common.modules.ui.compose_views.MobilCareComposeUIComponentsImpl
import com.trianglz.common.modules.ui.theme.MobilCareDimensImpl
import com.trianglz.common.modules.ui.theme.MobilCareLightColors
import com.trianglz.common.modules.ui.theme.Shapes
import com.trianglz.common.modules.ui.theme.Typography
import com.trianglz.core_compose.presentation.compose_ui.BaseTheme
import org.json.JSONArray
import org.json.JSONObject
import org.junit.Before
import org.junit.Rule
import java.io.File
import java.util.Locale
import kotlin.math.roundToInt

/**
 * Draws one composable on the JVM (no phone) and measures every node that carries a testTag.
 * The testTag is the Figma node id. Output: $RENDER_OUT/ui.render.png and ui.raw.json.
 */
abstract class DesignTwinHarness {

    @get:Rule
    val compose = createAndroidComposeRule<ComponentActivity>()

    /** The app's real theme, filled with the same values the app injects. */
    private val theme = BaseTheme().apply {
        lightBaseColors = MobilCareLightColors()
        darkBaseColors = MobilCareLightColors()
        shapes = Shapes
        typography = Typography
        dimens = setOf(MobilCareDimensImpl())
        mainUIComponents = setOf(MobilCareComposeUIComponentsImpl())
    }

    @Before
    fun arabic() {
        Locale.setDefault(Locale("ar"))
    }

    protected fun renderUi(frameW: Int, frameH: Int, statusBarDp: Int, content: @Composable () -> Unit) {
        val name = "ui"
        val activity = compose.activity
        WindowCompat.setDecorFitsSystemWindows(activity.window, false)
        compose.setContent {
            Box(Modifier.testTag(HARNESS_ROOT).requiredSize(frameW.dp, frameH.dp)) {
                theme.Base_Theme(darkTheme = false) { content() }
            }
        }
        compose.waitForIdle()
        compose.runOnUiThread {
            val density = activity.resources.displayMetrics.density
            val content = activity.findViewById<ViewGroup>(android.R.id.content).getChildAt(0)
            val insets = WindowInsetsCompat.Builder()
                .setInsets(WindowInsetsCompat.Type.statusBars(), Insets.of(0, (statusBarDp * density).roundToInt(), 0, 0))
                .setInsets(WindowInsetsCompat.Type.navigationBars(), Insets.NONE)
                .build()
            ViewCompat.dispatchApplyWindowInsets(content, insets)
        }
        compose.waitForIdle()

        val outDir = File(System.getenv("RENDER_OUT") ?: "build/design-twin-render").apply { mkdirs() }
        compose.runOnUiThread {
            val composeView = activity.findViewById<ViewGroup>(android.R.id.content).getChildAt(0) as ViewGroup
            val root = findRoot(composeView) ?: error("No ViewRootForTest found")
            val density = activity.resources.displayMetrics.density
            val rootView = root.view
            val full = Bitmap.createBitmap(rootView.width, rootView.height, Bitmap.Config.ARGB_8888)
            rootView.draw(Canvas(full))
            val harness = find(root.semanticsOwner.unmergedRootSemanticsNode) {
                it.config.getOrNull(SemanticsProperties.TestTag) == HARNESS_ROOT
            } ?: error("Harness root not found")
            val origin = harness.boundsInRoot
            val left = origin.left.roundToInt().coerceAtLeast(0)
            val top = origin.top.roundToInt().coerceAtLeast(0)
            val frame = Bitmap.createBitmap(
                full, left, top,
                origin.width.roundToInt().coerceAtMost(full.width - left),
                origin.height.roundToInt().coerceAtMost(full.height - top),
            )
            File(outDir, "$name.render.png").outputStream().use { frame.compress(Bitmap.CompressFormat.PNG, 100, it) }
            val nodes = JSONArray()
            fun walk(node: SemanticsNode) {
                val tag = node.config.getOrNull(SemanticsProperties.TestTag)
                if (tag != null && tag != HARNESS_ROOT) nodes.put(describe(node, tag, origin, density, frame))
                node.children.forEach { walk(it) }
            }
            walk(harness)
            val dump = JSONObject()
                .put("frame", JSONObject().put("w", frameW).put("h", frameH))
                .put("density", density.toDouble())
                .put("fontScale", activity.resources.configuration.fontScale.toDouble())
                .put("device", "Robolectric native graphics / API 36 (JVM, no phone)")
                .put("statusBarInsetDp", statusBarDp)
                .put("layoutDirection", "rtl")
                .put("screenshot", "$name.render.png")
                .put("nodes", nodes)
            File(outDir, "$name.raw.json").writeText(dump.toString(2))
        }
    }

    private fun findRoot(view: View): ViewRootForTest? {
        if (view is ViewRootForTest) return view
        if (view is ViewGroup) {
            for (i in 0 until view.childCount) findRoot(view.getChildAt(i))?.let { return it }
        }
        return null
    }

    private fun find(node: SemanticsNode, predicate: (SemanticsNode) -> Boolean): SemanticsNode? {
        if (predicate(node)) return node
        node.children.forEach { child -> find(child, predicate)?.let { return it } }
        return null
    }

    private fun describe(
        node: SemanticsNode,
        tag: String,
        origin: Rect,
        density: Float,
        image: Bitmap,
    ): JSONObject {
        val b = node.boundsInRoot
        fun dp(px: Float) = (px / density).toDouble()
        val json = JSONObject()
            .put("nodeId", tag)
            .put("x", dp(b.left - origin.left))
            .put("y", dp(b.top - origin.top))
            .put("width", dp(b.width))
            .put("height", dp(b.height))
        // Pixel just inside the left edge, vertically centred: the node's painted background.
        val sx = (b.left - origin.left + 3 * density).roundToInt().coerceIn(0, image.width - 1)
        val sy = (b.top - origin.top + b.height / 2).roundToInt().coerceIn(0, image.height - 1)
        json.put("bgSample", String.format("#%06x", image.getPixel(sx, sy) and 0xFFFFFF))

        node.config.getOrNull(SemanticsProperties.Text)?.let { texts ->
            json.put("text", texts.joinToString("") { it.text })
        }
        node.config.getOrNull(SemanticsProperties.ContentDescription)?.let {
            json.put("contentDescription", it.joinToString(" "))
        }
        val results = mutableListOf<TextLayoutResult>()
        node.config.getOrNull(SemanticsActions.GetTextLayoutResult)?.action?.invoke(results)
        results.firstOrNull()?.let { layout ->
            val style = layout.layoutInput.style
            val fontScale = layout.layoutInput.density.fontScale
            var lineLeft = Float.MAX_VALUE
            var lineRight = -Float.MAX_VALUE
            for (line in 0 until layout.lineCount) {
                lineLeft = minOf(lineLeft, layout.getLineLeft(line))
                lineRight = maxOf(lineRight, layout.getLineRight(line))
            }
            json.put(
                "textStyle",
                JSONObject()
                    .put("fontSize", style.fontSize.value.toDouble() * fontScale)
                    .put("lineHeight", if (style.lineHeight.isSp) style.lineHeight.value.toDouble() * fontScale else JSONObject.NULL)
                    .put("fontWeight", style.fontWeight?.weight ?: 400)
                    .put("letterSpacing", if (style.letterSpacing.isSp) style.letterSpacing.value.toDouble() else 0.0)
                    .put(
                        "color",
                        if (style.color.isSpecified) String.format("#%08x", style.color.toArgb()) else JSONObject.NULL,
                    )
                    .put("lineCount", layout.lineCount),
            )
            // Line offsets are relative to the paragraph width, which can be wider than the node
            // (RTL text in a hug box is laid out against the max width): shift back into the node.
            val shift = (layout.multiParagraph.width - layout.size.width).coerceAtLeast(0f)
            val inkStart = (lineLeft - shift).coerceAtLeast(0f)
            json.put(
                "textBox",
                JSONObject().put("x", dp(b.left - origin.left + inkStart)).put("w", dp(lineRight - lineLeft)),
            )
        }
        return json
    }

    private companion object {
        const val HARNESS_ROOT = "design-twin-harness-root"
    }
}
