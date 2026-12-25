import XCTest

final class EmbeddedQuizUITests: XCTestCase {
    override func setUpWithError() throws {
        continueAfterFailure = false
    }

    private func probe(in app: XCUIApplication) -> XCUIElement {
        let element = app.staticTexts.matching(identifier: "quizProgressProbe").firstMatch
        XCTAssertTrue(element.waitForExistence(timeout: 20), "test probe did not appear")
        return element
    }

    @discardableResult
    private func waitForProbe(
        _ probe: XCUIElement,
        id: Int,
        answers: Int? = nil,
        timeout: TimeInterval = 20,
        file: StaticString = #filePath,
        line: UInt = #line
    ) -> Bool {
        let deadline = Date().addingTimeInterval(timeout)
        repeat {
            let label = probe.label
            let idMatches = label.contains("id=\(id);")
            let answersMatch = answers.map { label.contains("answers=\($0);") } ?? true
            if idMatches && answersMatch { return true }
            RunLoop.current.run(until: Date().addingTimeInterval(0.15))
        } while Date() < deadline
        XCTFail("probe expected id=\(id) answers=\(answers.map(String.init) ?? "*"), got: \(probe.label)", file: file, line: line)
        return false
    }

    private func drag(
        _ webView: XCUIElement,
        fromX: CGFloat,
        toX: CGFloat,
        y: CGFloat
    ) {
        let start = webView.coordinate(withNormalizedOffset: CGVector(dx: fromX, dy: y))
        let end = webView.coordinate(withNormalizedOffset: CGVector(dx: toX, dy: y))
        start.press(forDuration: 0.05, thenDragTo: end)
    }

    func testSwipeAndTapWithNativePersistence() throws {
        let app = XCUIApplication()
        app.launchArguments = ["--uitest", "--reset-state", "--uitest-answer-after-return"]
        app.launch()

        let probe = probe(in: app)
        XCTAssertTrue(waitForProbe(probe, id: 1, answers: 0), "initial state should be question 1 with no answers")

        let webView = app.webViews.firstMatch
        XCTAssertTrue(webView.waitForExistence(timeout: 20), "quiz WKWebView did not appear")

        drag(webView, fromX: 0.80, toX: 0.20, y: 0.43)
        XCTAssertTrue(waitForProbe(probe, id: 2, answers: 0), "left swipe must move to question 2 without recording an answer")

        drag(webView, fromX: 0.20, toX: 0.80, y: 0.43)
        XCTAssertTrue(waitForProbe(probe, id: 1, answers: 0), "right swipe must move back to question 1 without recording an answer")

        // The test hook answers question 1 once it has observed a trip to question 2 and back.
        XCTAssertTrue(waitForProbe(probe, id: 1, answers: 1), "page logic must record an answer after the round-trip swipe")

        let attachment = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
        attachment.name = "quiz-after-swipes-and-answer"
        attachment.lifetime = .keepAlways
        add(attachment)
    }
}
