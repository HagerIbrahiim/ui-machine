package uimachine.render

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
import androidx.compose.ui.layout.LayoutCoordinates
import androidx.compose.ui.layout.LayoutInfo
import androidx.compose.ui.layout.positionInRoot
import androidx.compose.ui.platform.LocalLayoutDirection
import androidx.compose.ui.platform.ViewRootForTest
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.SemanticsActions
import androidx.compose.ui.semantics.SemanticsNode
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.semantics.getOrNull
import androidx.compose.ui.test.junit4.createAndroidComposeRule
import androidx.compose.ui.text.TextLayoutResult
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.SystemFontFamily
import androidx.compose.ui.unit.LayoutDirection
import androidx.compose.ui.unit.TextUnit
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.toSize
import androidx.core.graphics.Insets
import androidx.core.view.ViewCompat
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import org.json.JSONArray
import org.json.JSONObject
import org.junit.Before
import org.junit.Rule
import java.io.File
import java.util.Locale
import kotlin.math.roundToInt

/**
 * Draws one composable on the JVM (no phone) and measures every node that carries a testTag, and every text without one:
 * the texts inside a component the app already has. The testTag is the Figma node id. Output: $RENDER_OUT/<name>.render.png and <name>.raw.json.
 *
 * It knows no project: the project's theme comes from ProjectTheme(), a file written per job
 * in design/render/ (plain MaterialTheme until Claude fills in the app's own theme).
 */
abstract class DesignTwinHarness {

    @get:Rule
    val compose = createAndroidComposeRule<ComponentActivity>()

    @Before
    fun locale() {
        System.getenv("RENDER_LOCALE")?.takeIf { it.isNotBlank() }?.let { Locale.setDefault(Locale(it)) }
    }

    protected fun renderUi(name: String, frameW: Int, frameH: Int, statusBarDp: Int, content: @Composable () -> Unit) {
        val activity = compose.activity
        var direction = LayoutDirection.Ltr
        WindowCompat.setDecorFitsSystemWindows(activity.window, false)
        compose.setContent {
            direction = LocalLayoutDirection.current
            Box(Modifier.testTag(HARNESS_ROOT).requiredSize(frameW.dp, frameH.dp)) {
                ProjectTheme { content() }
            }
        }
        compose.waitForIdle()
        compose.runOnUiThread {
            val density = activity.resources.displayMetrics.density
            val root = activity.findViewById<ViewGroup>(android.R.id.content).getChildAt(0)
            val insets = WindowInsetsCompat.Builder()
                .setInsets(WindowInsetsCompat.Type.statusBars(), Insets.of(0, (statusBarDp * density).roundToInt(), 0, 0))
                .setInsets(WindowInsetsCompat.Type.navigationBars(), Insets.NONE)
                .build()
            ViewCompat.dispatchApplyWindowInsets(root, insets)
        }
        compose.waitForIdle()

        val outDir = File(System.getenv("RENDER_OUT") ?: "build/ui-machine-render").apply { mkdirs() }
        compose.runOnUiThread {
            val composeView = activity.findViewById<ViewGroup>(android.R.id.content).getChildAt(0) as ViewGroup
            val root = findRoot(composeView) ?: error("No ViewRootForTest found")
            val density = activity.resources.displayMetrics.density
            val rootView = root.view
            val full = Bitmap.createBitmap(rootView.width, rootView.height, Bitmap.Config.ARGB_8888)
            // Draw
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
            val texts = JSONArray()
            // Walks the semantics tree inside the harness frame and records element positions and properties into nodes and texts.
            fun walk(node: SemanticsNode) {
                val tag = node.config.getOrNull(SemanticsProperties.TestTag)
                when {
                    tag == HARNESS_ROOT -> Unit
                    tag != null -> nodes.put(describe(node, tag, origin, density, frame))
                    SemanticsProperties.Text in node.config -> texts.put(describe(node, "", origin, density, frame))
                }
                node.children.forEach { walk(it) }
            }
            walk(harness)
            // Bundles frame metadata & measurements
            val dump = JSONObject()
                .put("frame", JSONObject().put("w", frameW).put("h", frameH))
                .put("density", density.toDouble())
                .put("fontScale", activity.resources.configuration.fontScale.toDouble())
                .put("device", "Robolectric native graphics (JVM, no phone)")
                .put("statusBarInsetDp", statusBarDp)
                .put("layoutDirection", if (direction == LayoutDirection.Rtl) "rtl" else "ltr")
                .put("locale", Locale.getDefault().toLanguageTag())
                .put("screenshot", "$name.render.png")
                .put("nodes", nodes)
                .put("texts", texts)
            // Adds every laid-out box (tagged & untagged)
            allBoxes(harness.layoutInfo, origin, density, frame)?.let { dump.put("boxes", it) }
            File(outDir, "$name.raw.json").writeText(dump.toString(2))
        }
    }

    /**
     * Every box Compose laid out, with or without a tag, so that an icon or a circle inside an app part can be found by its
     * place. A layout only names its parent in public, so its children are read by reflection: null when this Compose
     * version has no such method, and then only tagged layers and texts are measured.
     */
    private fun allBoxes(root: LayoutInfo, origin: Rect, density: Float, image: Bitmap): JSONArray? {
        if (childrenOf(root) == null) return null
        val out = JSONArray()
        val seen = mutableSetOf<List<Int>>()
        fun add(at: LayoutCoordinates) {
            if (!at.isAttached || at.size.width == 0) return
            val place = at.positionInRoot()
            val x = place.x - origin.left
            val y = place.y - origin.top
            // One layout has a box per modifier, and most are the same one.
            if (!seen.add(listOf(x.roundToInt(), y.roundToInt(), at.size.width, at.size.height))) return
            val sx = (x + 3 * density).roundToInt()
            val sy = (y + at.size.height / 2f).roundToInt()
            out.put(
                JSONObject()
                    .put("x", (x / density).toDouble())
                    .put("y", (y / density).toDouble())
                    .put("width", (at.size.width / density).toDouble())
                    .put("height", (at.size.height / density).toDouble())
                    .apply {
                        if (sx in 0 until image.width && sy in 0 until image.height)
                            put("bgSample", String.format("#%06x", image.getPixel(sx, sy) and 0xFFFFFF))
                    },
            )
        }
        fun walk(layout: LayoutInfo) {
            if (!layout.isPlaced) return
            layout.getModifierInfo().forEach { add(it.coordinates) }
            add(layout.coordinates)
            childrenOf(layout)?.forEach { if (it is LayoutInfo) walk(it) }
        }
        return runCatching { walk(root) }.map { out }.getOrNull()
    }

    private fun childrenOf(layout: LayoutInfo): List<*>? = layout.javaClass.methods.firstOrNull {
        it.name.startsWith("getChildren") && it.parameterCount == 0 && List::class.java.isAssignableFrom(it.returnType)
    }?.invoke(layout) as List<*>?

    /** One image with nothing laid out inside it. Every image, also one from a library, is drawn by a "…Painter…" modifier. */
    private fun isPicture(layout: LayoutInfo): Boolean = runCatching {
        childrenOf(layout)?.isEmpty() == true &&
            layout.getModifierInfo().any { it.modifier.javaClass.simpleName.contains("Painter") }
    }.getOrDefault(false)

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

    private fun describe(node: SemanticsNode, tag: String, origin: Rect, density: Float, image: Bitmap): JSONObject {
        // What can be seen of it. A layer that is cut off completely has no such place: say where it would have been.
        val visible = node.boundsInRoot
        val cutOff = visible.isEmpty && node.size.width > 0 && node.size.height > 0
        val b = if (cutOff) Rect(node.positionInRoot, node.size.toSize()) else visible
        fun dp(px: Float) = (px / density).toDouble()
        val json = JSONObject()
            .put("nodeId", tag)
            .put("x", dp(b.left - origin.left))
            .put("y", dp(b.top - origin.top))
            .put("width", dp(b.width))
            .put("height", dp(b.height))
            .put("visible", !cutOff)
            .put("picture", isPicture(node.layoutInfo))
        // Pixel just inside the left edge, vertically centred: the node's painted background.
        val sx = (b.left - origin.left + 3 * density).roundToInt().coerceIn(0, image.width - 1)
        val sy = (b.top - origin.top + b.height / 2).roundToInt().coerceIn(0, image.height - 1)
        json.put("bgSample", String.format("#%06x", image.getPixel(sx, sy) and 0xFFFFFF))

        node.config.getOrNull(SemanticsProperties.Text)?.let { texts -> json.put("text", texts.joinToString("") { it.text }) }
        node.config.getOrNull(SemanticsProperties.ContentDescription)?.let { json.put("contentDescription", it.joinToString(" ")) }
        val results = mutableListOf<TextLayoutResult>()
        node.config.getOrNull(SemanticsActions.GetTextLayoutResult)?.action?.invoke(results)
        results.firstOrNull()?.let { layout ->
            val style = layout.layoutInput.style
            val fontScale = layout.layoutInput.density.fontScale
            val families = listOf(style.fontFamily) + layout.layoutInput.text.spanStyles.map { it.item.fontFamily }
            var lineLeft = Float.MAX_VALUE
            var lineRight = -Float.MAX_VALUE
            for (line in 0 until layout.lineCount) {
                lineLeft = minOf(lineLeft, layout.getLineLeft(line))
                lineRight = maxOf(lineRight, layout.getLineRight(line))
            }
            json.put(
                "textStyle",
                JSONObject()
                    .put("fontSize", fontSizeSp(style.fontSize)?.times(fontScale) ?: JSONObject.NULL)
                    .put("systemFont", families.all(::isSystemFont))
                    .put("lineHeight", if (style.lineHeight.isSp) style.lineHeight.value.toDouble() * fontScale else JSONObject.NULL)
                    .put("fontWeight", style.fontWeight?.weight ?: 400)
                    .put("letterSpacing", if (style.letterSpacing.isSp) style.letterSpacing.value.toDouble() else 0.0)
                    .put("color", if (style.color.isSpecified) String.format("#%08x", style.color.toArgb()) else JSONObject.NULL)
                    .put("lineCount", layout.lineCount),
            )
            // Line offsets are relative to the paragraph width, which can be wider than the node
            // (RTL text in a hug box is laid out against the max width): shift back into the node.
            val shift = (layout.multiParagraph.width - layout.size.width).coerceAtLeast(0f)
            val inkStart = (lineLeft - shift).coerceAtLeast(0f)
            json.put("textBox", JSONObject().put("x", dp(b.left - origin.left + inkStart)).put("w", dp(lineRight - lineLeft)))
            // The text's own full height. Bigger than the visible box = the box was forced shorter and letters can be cut.
            json.put("textHeight", dp(layout.multiParagraph.height))
            // Letters may stand out of a line that is shorter than the font. They are cut only when the text itself had no
            // room, or when something around it shows less than the whole text.
            json.put("cut", layout.didOverflowHeight || b.height < node.size.height - 1)
        }
        return json
    }

    /**
     * Compose draws a text without a size at 14 sp. Newer versions report that size, older ones report "unspecified" (NaN).
     * Null for a size in em: it depends on a size around it that cannot be read here.
     */
    private fun fontSizeSp(size: TextUnit): Double? = when {
        size.isSp -> size.value.toDouble()
        size.isEm -> null
        else -> DEFAULT_FONT_SIZE
    }

    /** True when no font was given, so Android draws its own instead of the app's. */
    private fun isSystemFont(family: FontFamily?): Boolean = family == null || family is SystemFontFamily

    private companion object {
        const val HARNESS_ROOT = "ui-machine-harness-root"
        const val DEFAULT_FONT_SIZE = 14.0
    }
}
